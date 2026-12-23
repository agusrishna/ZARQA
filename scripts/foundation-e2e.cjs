// Grandplan 1 order journeys, run through the real Functions, Rules and
// triggers on the emulators. Payments, couriers and refunds are simulated, so
// this proves ZARQA's own behaviour and not Midtrans or Biteship.
// Usage: npm run test:foundation
const assert = require('node:assert/strict');
const {randomUUID, randomBytes} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
process.env.METADATA_SERVER_DETECTION ??= 'none';
const PROJECT = 'demo-zarqa';
const {initializeApp} = require('firebase-admin/app');
const {getAuth} = require('firebase-admin/auth');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
initializeApp({projectId: PROJECT});
const auth = getAuth();
const db = getFirestore();

const FUNCTIONS = `http://127.0.0.1:5001/${PROJECT}/us-central1/`;
const DOCUMENTS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const WEBHOOK_SECRET = process.env.BITESHIP_WEBHOOK_SECRET || 'demo-zarqa-biteship-secret';
const DAY = 86400;
const now = () => Date.now() / 1000;

async function until(check, label, seconds = 30) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error('Timed out: ' + label);
    await delay(200);
  }
}

async function signIn(email, password = 'password123') {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key', {
    method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({email, password, returnSecureToken: true}),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.idToken;
}

let accounts = 0;
async function person(label, roles) {
  const email = `${label}-${Date.now().toString(36)}-${++accounts}@zarqa.test`;
  const {uid} = await auth.createUser({email, password: 'password123', displayName: label});
  if (roles) await auth.setCustomUserClaims(uid, {zarqa_roles: roles});
  await db.doc('users/' + uid).set({uid, email, displayName: label, addresses: [], ...(roles ? {roles, role: roles[0]} : {role: 'customer'}), createdAt: FieldValue.serverTimestamp()});
  return {uid, email, token: await signIn(email)};
}

async function call(name, who, data, again = true) {
  const response = await fetch(FUNCTIONS + name, {
    method: 'POST',
    headers: {'content-type': 'application/json', ...(who ? {authorization: 'Bearer ' + who.token} : {})},
    body: JSON.stringify({data}),
  });
  const body = await response.json().catch(() => ({}));
  // The emulator, not the function, answers with the bare socket error. Like a
  // buyer's app, repeat the same request once; a function that keeps dying still fails.
  if (again && !response.ok && !body.error && body.code === 'ECONNRESET') {
    console.log(`note  ${name}: the emulator dropped the connection, asking once more`);
    return call(name, who, data, false);
  }
  if (!response.ok) throw Object.assign(new Error(`${name}: ${body.error?.status} ${body.error?.message}`), {status: body.error?.status, http: response.status, text: body.error?.message});
  return body.result;
}
const refused = (promise, status, text) => assert.rejects(promise, error => {
  assert.equal(error.status, status, error.message);
  if (text) assert.match(error.text, text);
  return true;
});

const encode = value => value === null ? {nullValue: null} : typeof value === 'string' ? {stringValue: value}
  : typeof value === 'boolean' ? {booleanValue: value} : Number.isInteger(value) ? {integerValue: String(value)}
    : Array.isArray(value) ? {arrayValue: {values: value.map(encode)}} : {mapValue: {fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]))}};
/** A write or read as the signed-in person, so Firestore Rules decide. */
async function asClient(who, path, fields, times = []) {
  const name = `projects/${PROJECT}/databases/(default)/documents/${path}`;
  const headers = {'content-type': 'application/json', ...(who ? {authorization: 'Bearer ' + who.token} : {})};
  if (!fields) return (await fetch(`${DOCUMENTS}/${path}`, {headers})).status;
  const response = await fetch(DOCUMENTS + ':commit', {method: 'POST', headers, body: JSON.stringify({writes: [{
    update: {name, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, encode(v)]))},
    updateTransforms: times.map(fieldPath => ({fieldPath, setToServerValue: 'REQUEST_TIME'})),
  }]})});
  return response.status;
}
async function runSchedule(name, again = true) {
  const response = await fetch(`http://127.0.0.1:5001/functions/projects/${PROJECT}/triggers/us-central1-${name}-0`, {
    method: 'POST', headers: {'content-type': 'application/json'}, body: '{}',
  });
  const text = await response.text();
  // The scheduled jobs may run twice safely, as in production.
  if (again && !response.ok && text.includes('ECONNRESET')) {
    console.log(`note  ${name}: the emulator dropped the connection, asking once more`);
    return runSchedule(name, false);
  }
  assert.equal(response.status, 200, `${name}: ${text}`);
}

const products = new Map();
// What buyers really handed over in this run, kept apart from ZARQA's own books.
const collected = new Map();
async function product(label, extra = {}, stock = 20) {
  const ref = db.collection('products').doc();
  const sku = label.toUpperCase().replace(/\W/g, '').slice(0, 10) + '-M';
  await ref.set({
    id: ref.id, name: 'Contoh ' + label, slug: label, description: 'Produk contoh untuk tes.', category: 'Kaos',
    price: 100000, weight_grams: 300, variants: [{sku, size: 'M', color: 'Hitam', stock, reserved: 0}],
    images: [], isActive: true, soldCount: 0, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), ...extra,
  });
  await ref.collection('costs').doc('current').set({base_hpp: 40000});
  const item = {id: ref.id, sku, stock, ref};
  products.set(ref.id, item);
  return item;
}
async function stockOf(item) {
  const variant = (await item.ref.get()).get('variants')[0];
  return [variant.stock, variant.reserved];
}

const ADDRESS = {province: 'Provinsi Contoh', city: 'Kota Contoh', district: 'Taman', district_id: 'LOCAL-01234-taman', postalCode: '01234', detail: 'Jl. Contoh No. 1'};
async function quote(who, item, quantity = 1, point) {
  return call('calculate_shipping', who, {items: [{productId: item.id, sku: item.sku, quantity}], destination_district_id: ADDRESS.district_id, ...(point ? {destination_point: point} : {})});
}
async function checkout(who, item, {quantity = 1, courier = 'jne', service = 'reg', point, ...extra} = {}) {
  const rate = (await quote(who, item, quantity, point)).couriers.find(c => c.courier_code === courier && c.courier_service_code === service);
  assert.ok(rate, `${courier} ${service} is offered`);
  const request = {
    items: [{productId: item.id, sku: item.sku, quantity}], destination_district_id: ADDRESS.district_id,
    shipping: {customer_name: 'Pembeli Contoh', phone: '081200000000', address: {...ADDRESS, ...point}},
    courier: rate, requestId: randomUUID(), paymentChannel: 'bca_va', ...extra,
  };
  // On a slow computer a crowd on one product can outlast the server's own
  // retries. The buyer is then asked to press again, which repeats the request.
  let orderId;
  for (let press = 1; !orderId; press++) {
    try {
      ({orderId} = await call('checkout_payment', who, request));
    } catch (error) {
      if (press === 4 || !/^Stok sedang diperbarui/.test(error.text ?? '')) throw error;
      console.log('note  checkout_payment: stock was busy, the buyer presses again');
    }
  }
  return {id: orderId, ref: db.doc('orders/' + orderId), request};
}
const read = async order => (await order.ref.get()).data();
async function midtrans(order, status = 'settlement', change = {}) {
  const data = await read(order);
  const body = {order_id: data.payment.provider_order_id ?? order.id, transaction_id: order.transaction ??= randomUUID(), transaction_status: status, status_code: '200', gross_amount: data.financials.total.toFixed(2), ...change};
  return (await fetch(FUNCTIONS + 'midtrans_webhook', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})).status;
}
async function pay(order) {
  assert.equal(await midtrans(order), 200);
  const data = await read(order);
  assert.equal(data.payment.status, 'paid');
  collected.set(order.id, data.financials.total);
}
async function courierSays(order, status, secret = WEBHOOK_SECRET) {
  const provider = (await read(order)).shipping.biteship_order_id;
  return (await fetch(FUNCTIONS + 'biteship_webhook', {
    method: 'POST', headers: {'content-type': 'application/json', 'X-Zarqa-Biteship-Secret': secret},
    body: JSON.stringify({event: 'order.status', order_id: provider, status, courier_waybill_id: ''}),
  })).status;
}
async function deliver(order, ...statuses) {
  for (const status of statuses.length ? statuses : ['picked', 'inTransit', 'delivered']) assert.equal(await courierSays(order, status), 204);
}
async function pickup(order) {
  const {results, issues} = await call('biteship_request_pickup', staff.gudang, {orderIds: [order.id]});
  assert.deepEqual(issues, []);
  return results[0];
}
async function delivered(who, item, options) {
  const order = await checkout(who, item, options);
  await pay(order);
  await pickup(order);
  await deliver(order);
  return order;
}
async function photo(who, order, folder = who.uid) {
  const path = `return_photos/${folder}/${order.id}/${randomBytes(10).toString('hex')}.jpg`;
  const boundary = 'zarqa';
  const body = `--${boundary}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify({name: path, contentType: 'image/jpeg'})}\r\n--${boundary}\r\ncontent-type: image/jpeg\r\n\r\nfoto\r\n--${boundary}--`;
  const response = await fetch(`http://127.0.0.1:9199/v0/b/${PROJECT}.appspot.com/o?name=${encodeURIComponent(path)}`, {
    method: 'POST', headers: {'x-goog-upload-protocol': 'multipart', 'content-type': `multipart/related; boundary=${boundary}`, authorization: 'Bearer ' + who.token}, body,
  });
  return {path, status: response.status};
}

const staff = {};
const journeys = {
  async 'prepaid order with two vouchers, tracking, review and points'() {
    const [buyer, stranger, item] = [await person('beli'), await person('lain'), await product('lunas')];
    const areas = (await call('search_areas', buyer, {query: 'taman'})).areas;
    assert.equal(areas[0].id, ADDRESS.district_id);
    const order = await checkout(buyer, item, {quantity: 2, voucherCode: 'HEMAT10', shippingVoucherCode: 'ONGKIR10'});
    let data = await read(order);
    // 200.000 + 15.000 - 20.000 - 10.000
    assert.equal(data.financials.total, 185000);
    assert.ok(data.payment.instructions.va_number);
    assert.deepEqual(await stockOf(item), [20, 2]);
    assert.equal((await call('checkout_payment', buyer, order.request)).orderId, order.id, 'a retry returns the same order');
    await refused(call('checkout_payment', buyer, {...order.request, requestId: randomUUID(), expectedTotal: 1}), 'FAILED_PRECONDITION', /Total berubah/);
    await refused(call('checkout_payment', buyer, {...order.request, requestId: randomUUID(), courier: {...order.request.courier, price: 1}}), 'FAILED_PRECONDITION');
    assert.equal(await midtrans(order, 'settlement', {gross_amount: '1.00', transaction_id: randomUUID()}), 409, 'a wrong amount never pays');
    assert.equal((await read(order)).payment.status, 'pending');
    await pay(order);
    await pay(order);
    assert.deepEqual(await stockOf(item), [18, 0], 'a repeated notice takes stock once');
    assert.equal(await asClient(stranger, 'orders/' + order.id), 403);
    assert.equal(await asClient(buyer, 'orders/' + order.id), 200);
    assert.equal(await asClient(buyer, `orders/${order.id}/internal/financials`), 403, 'cost stays private');
    for (const name of ['biteship_request_pickup', 'biteship_reconcile_shipment', 'review_return_request', 'resolve_shipment_followup', 'set_user_role']) {
      await refused(call(name, buyer, {orderIds: [order.id], orderId: order.id}), 'PERMISSION_DENIED');
    }
    const both = await Promise.all([1, 2].map(() => call('biteship_request_pickup', staff.gudang, {orderIds: [order.id]})));
    assert.equal(both.flatMap(r => r.results).filter(r => r.created).length, 1, 'two clicks book one courier');
    assert.equal((await call('biteship_shipping_label', staff.gudang, {orderId: order.id, paperSize: '10x15cm'})).mode, 'preview');
    assert.equal(await courierSays(order, 'delivered', 'wrong'), 401);
    await refused(call('complete_order', buyer, {orderId: order.id}), 'FAILED_PRECONDITION');
    await deliver(order);
    await deliver(order, 'picked');
    assert.equal((await read(order)).shipping.status, 'delivered', 'an old notice does not move an order back');
    await refused(call('complete_order', stranger, {orderId: order.id}), 'PERMISSION_DENIED');
    await call('complete_order', buyer, {orderId: order.id});
    data = await until(async () => { const d = await read(order); return d.stats_applied && d; }, 'sales total');
    assert.equal(data.status, 'completed');
    // Goods paid 180.000 at one point per 1.000.
    await until(async () => (await db.doc('zarqa_loyalty/' + buyer.uid).get()).get('balance') === 180, 'points');
    const review = {userId: buyer.uid, userName: 'Pembeli Contoh', orderId: order.id, rating: 5, text: 'Bagus.'};
    const reviewPath = `products/${item.id}/reviews/${order.id}_${item.id}`;
    assert.equal(await asClient(stranger, reviewPath, {...review, userId: stranger.uid}, ['createdAt']), 403);
    assert.equal(await asClient(buyer, `products/${item.id}/reviews/extra`, review, ['createdAt']), 403, 'one review per product and order');
    assert.equal(await asClient(buyer, reviewPath, review, ['createdAt']), 200);
    await until(async () => (await item.ref.get()).get('ratingCount') === 1, 'rating');
    await until(async () => (await db.collection(`users/${buyer.uid}/notifications`).get()).size > 0
      || (await db.collectionGroup('notifications').get()).docs.some(d => JSON.stringify(d.data()).includes(order.id)), 'buyer notice');
    for (const code of ['HEMAT10', 'ONGKIR10']) assert.ok((await db.doc('vouchers/' + code).get()).get('redeemedCount') >= 1);
  },

  async 'return with a photo, goods back, automatic refund and restock'() {
    const [buyer, stranger, item] = [await person('retur'), await person('usil'), await product('retur')];
    const order = await delivered(buyer, item, {quantity: 2});
    await call('complete_order', buyer, {orderId: order.id});
    const claim = {orderId: order.id, reason: 'Jahitan lepas.', reasonCode: 'damaged', items: [{index: 0, quantity: 1}]};
    await refused(call('submit_return_request', buyer, {...claim, photos: []}), 'INVALID_ARGUMENT', /foto/);
    assert.equal((await photo(stranger, order, buyer.uid)).status, 403, 'nobody adds photos to another buyer');
    const proof = await photo(buyer, order);
    assert.equal(proof.status, 200);
    await refused(call('submit_return_request', stranger, {...claim, photos: [proof.path]}), 'INVALID_ARGUMENT');
    assert.equal((await call('submit_return_request', buyer, {...claim, photos: [proof.path]})).status, 'submitted');
    await refused(call('advance_return_request', staff.gudang, {orderId: order.id, action: 'receive'}), 'FAILED_PRECONDITION');
    await call('review_return_request', staff.retur, {orderId: order.id, decision: 'approved', decisionNote: 'Kirim kembali.'});
    await refused(call('advance_return_request', stranger, {orderId: order.id, action: 'ship', courier: 'JNE', waybill: 'X1'}), 'NOT_FOUND');
    await call('advance_return_request', buyer, {orderId: order.id, action: 'ship', courier: 'JNE', waybill: 'CONTOH1'});
    await call('advance_return_request', staff.gudang, {orderId: order.id, action: 'receive'});
    await call('advance_return_request', staff.gudang, {orderId: order.id, action: 'inspect', result: 'checked', inspectionNote: 'Sesuai.'});
    const data = await read(order);
    assert.equal(data.refund.status, 'sent');
    assert.equal(data.refund.amount, 100000, 'one of two units');
    assert.equal(data.return_request.status, 'refunded');
    const entries = (await db.collection('zarqa_finance_entries').where('orderId', '==', order.id).get()).docs;
    assert.deepEqual(entries.map(e => e.get('amount')), [100000]);
    const restock = {orderId: order.id, action: 'restock', items: [{index: 0, quantity: 1}], note: 'Layak jual.'};
    await refused(call('record_return_inventory', staff.gudang, {...restock, items: [{index: 0, quantity: 2}]}), 'INVALID_ARGUMENT');
    await call('record_return_inventory', staff.gudang, restock);
    await call('record_return_inventory', staff.gudang, restock);
    assert.deepEqual(await stockOf(item), [19, 0], 'the returned unit is sellable once');
    // 200 points earned, 100 taken back.
    await until(async () => (await db.doc('zarqa_loyalty/' + buyer.uid).get()).get('balance') === 100, 'points taken back');
  },

  async 'an unanswered return and a missing inspection still end in a refund'() {
    const [buyer, item] = [await person('diam'), await product('diam')];
    const order = await delivered(buyer, item);
    await call('submit_return_request', buyer, {orderId: order.id, reason: 'Kekecilan.', reasonCode: 'size', items: [{index: 0, quantity: 1}], photos: []});
    const request = db.doc('return_requests/' + order.id);
    await request.update({respond_due_at: now() - 5});
    await schedule(async () => (await request.get()).get('status') === 'approved');
    await call('advance_return_request', buyer, {orderId: order.id, action: 'ship', courier: 'JNE', waybill: 'CONTOH2'});
    await call('advance_return_request', staff.gudang, {orderId: order.id, action: 'receive'});
    await request.update({inspect_due_at: now() - 5});
    await schedule(async () => (await read(order)).refund?.status === 'sent');
    assert.equal((await read(order)).refund.amount, 100000, 'the buyer keeps paying for shipping when the size is wrong');
  },

  async 'a declined return and a closed return window'() {
    const [buyer, item] = [await person('tolak'), await product('tolak')];
    const order = await delivered(buyer, item);
    const claim = {orderId: order.id, reason: 'Berubah pikiran.', reasonCode: 'changed_mind', items: [{index: 0, quantity: 1}], photos: []};
    await call('submit_return_request', buyer, claim);
    await call('review_return_request', staff.retur, {orderId: order.id, decision: 'declined', decisionNote: 'Sudah dipakai.'});
    assert.equal((await read(order)).refund, undefined);
    const late = await delivered(buyer, item);
    await late.ref.update({'shipping.delivered_at': now() - 40 * DAY});
    await refused(call('submit_return_request', buyer, {...claim, orderId: late.id}), 'FAILED_PRECONDITION', /Batas/);
    await late.ref.update({'shipping.auto_complete_at': now() - 5});
    await schedule(async () => (await read(late)).status === 'completed');
  },

  async 'cash on delivery: paid at the door, refused parcels, and the pause'() {
    const [buyer, item, pre] = [await person('cod'), await product('cod'), await product('codpo', {preorderDays: 7})];
    const good = await checkout(buyer, item, {paymentChannel: 'cod'});
    let data = await read(good);
    assert.equal(data.payment.status, 'cod');
    assert.equal(data.financials.cod_fee, 2300, '2 percent of 115.000');
    assert.deepEqual(await stockOf(item), [19, 0]);
    await refused(call('change_payment_method', buyer, {orderId: good.id, channel: 'qris'}), 'FAILED_PRECONDITION');
    await pickup(good);
    await deliver(good);
    data = await read(good);
    assert.deepEqual([data.payment.status, data.status], ['paid', 'shipped']);
    collected.set(good.id, 117300);
    await refused(checkout(buyer, pre, {paymentChannel: 'cod'}), 'FAILED_PRECONDITION', /Pre-Order/);
    await refused(checkout(buyer, item, {paymentChannel: 'cod', courier: 'jnt', service: 'ez'}), 'FAILED_PRECONDITION', /COD/);
    for (let round = 0; round < 2; round++) {
      const bad = await checkout(buyer, item, {paymentChannel: 'cod'});
      await pickup(bad);
      await deliver(bad, 'picked', 'inTransit', 'returnInTransit', 'returned');
      await call('resolve_shipment_followup', staff.operasional, {orderId: bad.id, action: 'refund', note: 'Tidak diterima.'});
      data = await read(bad);
      assert.deepEqual([data.status, data.payment.status, data.refund], ['cancelled', 'failed', undefined], 'nothing was paid, nothing is refunded');
      const parcel = {orderId: bad.id, action: 'restock', items: [{index: 0, quantity: 1}], note: 'Utuh.'};
      await call('record_returned_parcel_stock', staff.gudang, parcel);
      await call('record_returned_parcel_stock', staff.gudang, parcel);
    }
    assert.deepEqual(await stockOf(item), [19, 0]);
    await refused(checkout(buyer, item, {paymentChannel: 'cod'}), 'FAILED_PRECONDITION', /tidak diterima/);
    const undone = await checkout(await person('codbatal'), item, {paymentChannel: 'cod'});
    await call('resolve_shipment_followup', staff.operasional, {orderId: undone.id, action: 'cancel_cod', note: 'Stok rusak.'});
    assert.deepEqual(await stockOf(item), [19, 0]);
  },

  async 'unpaid orders: another method, buyer cancellation, expiry and a late payment'() {
    const [buyer, item] = [await person('batal'), await product('batal')];
    const first = await checkout(buyer, item, {voucherCode: 'KUOTA1'});
    await refused(checkout(await person('kuota'), item, {voucherCode: 'KUOTA1'}), 'FAILED_PRECONDITION', /habis/);
    assert.equal((await call('change_payment_method', buyer, {orderId: first.id, channel: 'qris'})).result, 'started');
    assert.equal((await read(first)).payment.channel, 'qris');
    const reason = 'not_needed';
    await refused(call('cancel_unpaid_order', await person('orang'), {orderId: first.id, reason}), 'NOT_FOUND');
    assert.equal((await call('cancel_unpaid_order', buyer, {orderId: first.id, reason})).result, 'cancelled');
    assert.deepEqual(await stockOf(item), [20, 0]);
    assert.equal((await db.doc('vouchers/KUOTA1').get()).get('reservedCount'), 0, 'the voucher is free again');
    const second = await checkout(buyer, item);
    await second.ref.update({reservation_expires_at: now() - 5});
    await schedule(async () => (await read(second)).status === 'cancelled');
    assert.deepEqual(await stockOf(item), [20, 0]);
    await midtrans(second);
    assert.equal((await read(second)).status, 'cancelled');
    assert.ok((await db.doc('payment_reconciliation/' + second.transaction).get()).exists, 'a late payment waits for a person');
    await refused(call('resolve_payment_reconciliation', staff.gudang, {recordId: second.transaction, action: 'close', note: 'x'}), 'PERMISSION_DENIED');
    await call('resolve_payment_reconciliation', staff.keuangan, {recordId: second.transaction, action: 'close', note: 'Dikembalikan di Midtrans.'});
  },

  async 'a shipment the courier never took: sent again, then refunded and restocked'() {
    const [buyer, item] = [await person('gagal'), await product('gagal')];
    const order = await checkout(buyer, item);
    await pay(order);
    await pickup(order);
    await deliver(order, 'cancelled');
    await call('resolve_shipment_followup', staff.operasional, {orderId: order.id, action: 'reship', note: 'Panggil lagi.'});
    assert.equal((await read(order)).shipping.status, 'pending');
    assert.equal((await pickup(order)).created, true);
    assert.match((await read(order)).shipping.biteship_order_id, /-R1$/);
    await deliver(order, 'rejected');
    await call('resolve_shipment_followup', staff.operasional, {orderId: order.id, action: 'refund', note: 'Batalkan.'});
    const data = await read(order);
    assert.deepEqual([data.status, data.refund.status, data.refund.amount], ['cancelled', 'sent', 115000]);
    assert.deepEqual(await stockOf(item), [20, 0]);
  },

  async 'pre-order keeps its shipping promise'() {
    const [buyer, item] = [await person('po'), await product('po', {preorderDays: 7})];
    const order = await checkout(buyer, item);
    const data = await read(order);
    assert.equal(data.items[0].preorder_days, 7);
    await pay(order);
    await pickup(order);
  },

  async 'the warehouse ships five orders at once and prints them again'() {
    const [buyer, item] = [await person('banyak'), await product('banyak')];
    const orders = [];
    for (let i = 0; i < 5; i++) orders.push(await checkout(buyer, item));
    await Promise.all(orders.map(pay));
    const ids = orders.map(order => order.id);
    const first = await call('biteship_request_pickup', staff.gudang, {orderIds: ids});
    const again = await call('biteship_request_pickup', staff.owner, {orderIds: ids});
    assert.deepEqual([first.results.filter(r => r.created).length, again.results.filter(r => r.created).length], [5, 0], 'the second click books nothing');
    assert.equal(new Set(first.results.map(r => r.waybill_number)).size, 5, 'every parcel has its own waybill');
    const before = await Promise.all(orders.map(read));
    for (let copy = 0; copy < 2; copy++) for (const id of ids) await call('biteship_shipping_label', staff.gudang, {orderId: id, paperSize: 'a4'});
    const after = await Promise.all(orders.map(read));
    assert.deepEqual(after.map(o => o.shipping), before.map(o => o.shipping), 'printing again changes no shipment');
    assert.deepEqual(await stockOf(item), [15, 0]);
  },

  async 'the last units are never sold twice'() {
    const item = await product('rebutan', {}, 3);
    const buyers = await Promise.all(Array.from({length: 8}, (_, i) => person('rebut' + i)));
    const results = await Promise.allSettled(buyers.map(buyer => checkout(buyer, item)));
    const placed = results.filter(r => r.status === 'fulfilled').map(r => r.value);
    assert.equal(placed.length, 3, results.filter(r => r.status === 'rejected').map(r => r.reason.message).join(' | '));
    assert.deepEqual(await stockOf(item), [3, 3]);
    await Promise.all(placed.map(pay));
    assert.deepEqual(await stockOf(item), [0, 0]);
  },

  async 'an instant courier needs a map point and calls the driver by itself'() {
    const [buyer, item] = [await person('instan'), await product('instan')];
    const far = await quote(buyer, item);
    assert.ok(far.needsPoint);
    assert.ok(!far.couriers.some(c => c.courier_code === 'gojek'));
    const order = await checkout(buyer, item, {courier: 'gojek', service: 'instant', point: {latitude: -7.09, longitude: 107.45}});
    await pay(order);
    assert.ok((await read(order)).shipping.auto_pickup_at > now());
    await order.ref.update({'shipping.auto_pickup_at': now() - 5});
    await runSchedule('recover_shipping_status');
    const {shipping} = await until(async () => { const d = await read(order); return d.shipping.pickup_state === 'booked' && d; }, 'driver');
    assert.equal(shipping.auto_pickup_at, undefined);
  },

  async 'account deletion waits until nothing is open, then removes the person'() {
    const [buyer, item] = [await person('hapus'), await product('hapus')];
    const order = await checkout(buyer, item);
    const path = 'zarqa_account_deletions/' + buyer.uid;
    const ask = () => asClient(buyer, path, {status: 'pending'}, ['updatedAt']);
    const state = async () => (await db.doc(path).get()).data();
    assert.equal(await asClient(await person('jahat'), path, {status: 'pending'}, ['updatedAt']), 403);
    assert.equal(await ask(), 200);
    await refused(checkout(buyer, item), 'FAILED_PRECONDITION', /dihapus/);
    await schedule(async () => (await state()).status === 'blocked');
    assert.equal((await state()).reason, 'order');
    await pay(order);
    await pickup(order);
    await deliver(order);
    await call('complete_order', buyer, {orderId: order.id});
    assert.equal(await ask(), 200);
    await schedule(async () => (await state()).reason === 'return_window');
    await order.ref.update({'shipping.delivered_at': now() - 40 * DAY});
    assert.equal((await photo(buyer, order)).status, 200);
    assert.equal(await ask(), 200);
    await schedule(async () => (await state()).status === 'done');
    const left = await (await fetch(`http://127.0.0.1:9199/storage/v1/b/${PROJECT}.appspot.com/o?prefix=return_photos/${buyer.uid}/`, {headers: {authorization: 'Bearer owner'}})).json();
    assert.equal((left.items ?? []).length, 0, 'photos are gone');
    await assert.rejects(auth.getUser(buyer.uid));
    assert.equal((await db.doc('users/' + buyer.uid).get()).exists, false);
    const kept = JSON.stringify(await read(order));
    for (const secret of ['Pembeli Contoh', '081200000000', 'Jl. Contoh', buyer.uid]) assert.ok(!kept.includes(secret), secret + ' is gone');
    assert.equal((await read(order)).financials.total, 115000, 'the books stay');
  },

  async 'staff access ends the moment the owner removes it'() {
    const worker = await person('staf', ['warehouse_staff']);
    await call('biteship_request_pickup', worker, {orderIds: ['TIDAK-ADA']});
    await refused(call('set_user_role', worker, {uid: worker.uid, roles: ['owner']}), 'PERMISSION_DENIED');
    await refused(call('set_user_role', staff.owner, {uid: staff.owner.uid, roles: []}), 'FAILED_PRECONDITION');
    await call('set_user_role', staff.owner, {uid: worker.uid, roles: []});
    await assert.rejects(call('biteship_request_pickup', worker, {orderIds: ['TIDAK-ADA']}), error => [401, 403].includes(error.http));
  },
};

// One run of the 15-minute job serves every journey waiting for it.
let running = null;
async function schedule(done) {
  for (let round = 0; round < 6; round++) {
    if (running) await running;
    running ??= runSchedule('release_expired_reservations').finally(() => { running = null; });
    await running;
    if (await done()) return;
  }
  assert.fail('The scheduled job did not finish: ' + done);
}

async function main() {
  assert.equal(process.env.GCLOUD_PROJECT ?? PROJECT, PROJECT, 'emulators only');
  for (const [name, roles] of Object.entries({owner: ['owner'], gudang: ['warehouse_manager'], operasional: ['operations'], retur: ['returns_manager'], keuangan: ['finance']})) staff[name] = await person(name, roles);
  const later = Date.now() + 30 * DAY * 1000;
  const voucher = (code, extra) => db.doc('vouchers/' + code).set({code, isActive: true, discountType: 'fixed', minSpend: 0, maxDiscount: 0, expiresAt: later, reservedCount: 0, redeemedCount: 0, ...extra});
  await Promise.all([
    db.doc('zarqa_settings/cod').set({enabled: true, maxTotal: 1000000, feePermille: 20, blockAfter: 2, blockDays: 60}),
    db.doc('zarqa_settings/returns').set({days: 7, autoApproveDays: 2, autoRefund: true}),
    db.doc('zarqa_settings/loyalty').set({enabled: true, earnPer: 1000, pointValue: 1, maxRedeemPercent: 50, expiryMonths: 12}),
    db.doc('zarqa_settings/shipping').set({services: ['jne:reg', 'jnt:ez', 'sicepat:reg', 'gojek:instant'], originLatitude: -7.1, originLongitude: 107.45, autoCallInstant: 5}),
    voucher('HEMAT10', {discountType: 'percentage', discountValue: 10}),
    voucher('ONGKIR10', {kind: 'shipping', discountValue: 10000}),
    voucher('KUOTA1', {discountValue: 5000, usageLimit: 1}),
  ]);
  const only = process.argv[2];
  const picked = Object.entries(journeys).filter(([name]) => !only || name.includes(only));
  let failed = 0;
  await Promise.all(picked.map(async ([name, run]) => {
    const start = Date.now();
    try { await run(); console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`); }
    catch (error) { failed++; console.log(`FAIL  ${name}\n      ${String(error.stack).split('\n').slice(0, 9).join('\n      ')}`); }
  }));
  // Nothing may be oversold, and no unit may stay held by a finished order.
  const orders = (await db.collection('orders').get()).docs.map(d => d.data());
  for (const item of products.values()) {
    const [stock, reserved] = await stockOf(item);
    const waiting = orders.filter(o => o.status === 'awaiting_payment').flatMap(o => o.items).filter(i => i.productId === item.id).reduce((n, i) => n + i.quantity, 0);
    if (stock < 0 || reserved !== waiting) { failed++; console.log(`FAIL  stock of ${item.sku}: ${stock} left, ${reserved} held, ${waiting} waiting`); }
  }
  // The books: every payment is an order's sale, and the daily totals and refund entries add up to the same money.
  const add = (list, pick) => list.reduce((sum, value) => sum + (pick(value) ?? 0), 0);
  const all = (await db.collection('orders').get()).docs;
  const paid = all.filter(d => d.get('payment.status') === 'paid');
  for (const [id, amount] of collected) if (paid.find(d => d.id === id)?.get('financials.total') !== amount) { failed++; console.log(`FAIL  books: ${id} took ${amount}`); }
  try {
    const sales = add(paid, d => d.get('financials.total'));
    await until(async () => add((await db.collection('daily_stats').get()).docs, d => d.get('gmv')) === sales, 'daily sales equal paid orders');
    const returns = all.filter(d => d.get('refund.source') === 'return' && d.get('refund.status') === 'sent');
    const entries = (await db.collection('zarqa_finance_entries').where('kind', '==', 'refund').get()).docs;
    assert.equal(add(entries, d => d.get('amount')), add(returns, d => d.get('refund.amount')), 'refund entries equal refunds sent');
    const strays = paid.filter(d => !collected.has(d.id) && !process.env.ZARQA_KEEP_DATA);
    assert.equal(strays.length, 0, 'an order is paid without a payment');
    console.log(`ok    books: ${paid.length} payments, Rp${sales.toLocaleString('id-ID')} in, Rp${add(returns, d => d.get('refund.amount')).toLocaleString('id-ID')} back for returns`);
  } catch (error) { failed++; console.log('FAIL  books: ' + error.message); }
  console.log(`${picked.length} journeys, ${failed} failed, ${orders.length} orders`);
  process.exit(failed ? 1 : 0);
}
main().catch(error => { console.error(error); process.exit(1); });

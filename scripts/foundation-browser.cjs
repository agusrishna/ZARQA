// Grandplan 1 on a phone screen: every route for a buyer, the warehouse and the
// owner, and both ways to buy, in real Chrome against the emulators.
// Needs a web build made with NEXT_PUBLIC_USE_EMULATOR=true and playwright-core.
// Usage: npm run test:foundation (it runs after foundation-e2e.cjs, whose orders fill the screens)
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {existsSync, mkdirSync, readdirSync} = require('node:fs');
const {join, relative, sep} = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.METADATA_SERVER_DETECTION ??= 'none';
const {initializeApp} = require('firebase-admin/app');
const {getAuth} = require('firebase-admin/auth');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const {chromium} = require(require.resolve('playwright-core', {paths: [process.env.ZARQA_PLAYWRIGHT_DIR ?? join(process.cwd(), '.rust-local')]}));

const PROJECT = 'demo-zarqa';
const PORT = 3100;
const ORIGIN = `http://localhost:${PORT}`;
const SHOTS = join(process.cwd(), '.next', 'foundation');
initializeApp({projectId: PROJECT});
const auth = getAuth();
const db = getFirestore();
const PASSWORD = 'password123';
const problems = [];
const timings = [];
const started = Date.now();
const since = () => `${((Date.now() - started) / 1000).toFixed(0)}s`;
const note = (where, text) => { problems.push(`${where}: ${text}`); console.log(`FAIL  ${where}: ${text}`); };

async function account(label, roles) {
  const email = `layar-${label}-${Date.now().toString(36)}@zarqa.test`;
  const {uid} = await auth.createUser({email, password: PASSWORD, displayName: label});
  if (roles) await auth.setCustomUserClaims(uid, {zarqa_roles: roles});
  await db.doc('users/' + uid).set({uid, email, displayName: label, addresses: [], role: roles?.[0] ?? 'customer', ...(roles ? {roles} : {}), createdAt: FieldValue.serverTimestamp()});
  return {uid, email};
}

// Browser messages that say nothing about the page itself.
const NOISE = /Download the React DevTools|emulator|Failed to load resource: net::ERR_(FAILED|ABORTED|BLOCKED)|webpack-hmr|preload|\[Fast Refresh\]/i;
async function phone(browser, label) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, locale: 'id-ID', timezoneId: 'Asia/Jakarta'});
  // Every seller shortcut, so the walk opens pages that simple mode leaves out.
  await context.addInitScript(() => { try { localStorage.setItem('zarqa-seller-semua-menu', '1'); } catch { /* about:blank has no storage */ } });
  // The test never talks to anything outside this computer.
  await context.route(url => !['localhost', '127.0.0.1'].includes(url.hostname), route => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => note(`${label} ${new URL(page.url()).pathname}`, 'page error ' + error.message.slice(0, 200)));
  page.on('console', message => {
    if (message.type() === 'error' && !NOISE.test(message.text())) note(`${label} ${new URL(page.url()).pathname}`, 'console ' + message.text().slice(0, 240));
  });
  return page;
}
// Pages that only send the visitor on.
const REDIRECTS = {'/seller': '/seller/dashboard', '/chat': '/chat/toko'};
async function logIn(page, email) {
  await page.goto(ORIGIN + '/login');
  await page.getByPlaceholder('Email').fill(email);
  await page.getByPlaceholder('Password').fill(PASSWORD);
  const session = page.waitForResponse(response => response.url().includes('/api/') && response.request().method() === 'POST' && response.ok());
  await page.getByRole('button', {name: 'Masuk', exact: true}).click();
  await session;
  await page.waitForURL(ORIGIN + '/');
}

/** Every page of the app, from the files, so a new route cannot be missed. */
function routes(folder = join(process.cwd(), 'app'), found = []) {
  for (const entry of readdirSync(folder, {withFileTypes: true})) {
    if (entry.isDirectory()) routes(join(folder, entry.name), found);
    else if (entry.name === 'page.tsx') found.push('/' + relative(join(process.cwd(), 'app'), folder).split(sep).filter(part => part && !part.startsWith('(')).join('/'));
  }
  return found;
}
const REFUSAL = /hanya untuk (owner|staf yang)|Halaman ini khusus|dibatasi\.|Akses .{0,40}dibutuhkan/i;
/** `offered`: the app itself linked here, so a refusal is a dead end. */
async function look(page, who, path, offered = false) {
  const label = `${who} ${path}`;
  const began = Date.now();
  try {
    const response = await page.goto(ORIGIN + path, {waitUntil: 'domcontentloaded'});
    if (!response || response.status() >= 400) return note(label, 'HTTP ' + response?.status());
    // A redirect can finish after the first paint and would cut off the next visit.
    if (REDIRECTS[path]) await page.waitForURL(ORIGIN + REDIRECTS[path]);
    // Loading text must end, and the page must say something.
    await page.waitForFunction(() => {
      const text = document.body.innerText.trim();
      return text.length > 20 && !/(^|\n)\s*Memuat[^\n]*(…|\.\.\.)\s*(\n|$)/.test(text);
    }, null, {timeout: 15000}).catch(() => note(label, 'still loading after 15 seconds'));
    const state = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - window.innerWidth,
      text: document.body.innerText,
      unnamed: [...document.querySelectorAll('button, a[href]')].filter(node => node.offsetParent && !node.textContent.trim() && !node.getAttribute('aria-label') && !node.getAttribute('title') && !node.querySelector('img[alt]:not([alt=""]), svg[aria-label], title')).map(node => node.outerHTML.slice(0, 160)),
    }));
    const landed = new URL(page.url()).pathname;
    if (landed !== path.split('?')[0] && landed !== REDIRECTS[path]) note(label, 'went to ' + landed);
    if (state.wide > 1) { note(label, `${state.wide}px wider than the screen`); await page.screenshot({path: join(SHOTS, label.replace(/\W+/g, '-') + '.png')}); }
    if (state.unnamed.length) note(label, `${state.unnamed.length} buttons without a name: ${state.unnamed[0]}`);
    const bad = state.text.match(/Application error|Internal Server Error|belum bisa dimuat|gagal dimuat|permission-denied|Missing or insufficient|\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date/i);
    if (bad) note(label, `shows "${bad[0]}"`);
    if (offered && REFUSAL.test(state.text)) note(label, 'is in this role\'s menu but refuses it');
  } catch (error) { note(label, error.message.split('\n')[0]); }
  timings.push([Date.now() - began, label]);
}

async function webhook(name, body, headers = {}) {
  const response = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/${name}`, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
  assert.ok(response.ok, name + ' ' + response.status);
}
const orderIn = url => decodeURIComponent(new URL(url).pathname.split('/')[2]);

async function buying(browser, product, staffPage) {
  const buyer = await phone(browser, 'belanja');
  await buyer.goto(ORIGIN + '/register');
  const email = `layar-baru-${Date.now().toString(36)}@zarqa.test`;
  await buyer.getByPlaceholder('Nama Lengkap').fill('Pembeli Layar');
  await buyer.getByPlaceholder('Email').fill(email);
  await buyer.getByPlaceholder('Password').fill(PASSWORD);
  await buyer.locator('form button[type=submit]').click();
  await buyer.waitForURL(url => !url.pathname.includes('register'));

  const choose = async (open, confirm) => {
    await buyer.goto(`${ORIGIN}/product/${product}`);
    await buyer.getByRole('button', {name: open}).click();
    const sheet = buyer.getByRole('dialog');
    await sheet.getByRole('button', {name: 'Hitam', exact: true}).click();
    await sheet.getByRole('button', {name: 'M', exact: true}).click();
    await sheet.getByRole('button', {name: confirm}).click();
    await sheet.waitFor({state: 'hidden'});
  };
  const order = async () => {
    await buyer.getByText('Transfer Bank BCA').or(buyer.getByText(/BCA/)).first().click();
    const make = buyer.getByRole('button', {name: 'Buat Pesanan'});
    await buyer.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.innerText.includes('Buat Pesanan') && !b.disabled));
    await make.click();
    await buyer.waitForURL(/\/orders\/[^/]+\/pay/);
    return orderIn(buyer.url());
  };

  // Path 1: buy now, with the first address typed on the phone.
  await choose('Beli Sekarang', 'Beli Sekarang');
  await buyer.waitForURL(/\/checkout/);
  await buyer.getByRole('button', {name: 'Tambah Alamat Pengiriman'}).click();
  await buyer.getByPlaceholder('Label (mis. Rumah, Kantor)').fill('Rumah');
  await buyer.getByPlaceholder('Nama Penerima').fill('Pembeli Layar');
  await buyer.getByPlaceholder('No. Telepon').fill('081200000000');
  await buyer.getByPlaceholder('Cari kecamatan, kota, atau kode pos').fill('taman');
  await buyer.getByText(/Taman, Kota Contoh/).first().click();
  await buyer.getByPlaceholder(/Detail alamat/).fill('Jl. Contoh No. 1');
  await buyer.getByRole('dialog').locator('button[type=submit]').click();
  const first = await order();

  // Closing the page must not lose the payment.
  await buyer.goto('about:blank');
  await buyer.goto(ORIGIN + '/orders');
  await buyer.getByRole('link', {name: /^Bayar/}).first().click();
  await buyer.waitForURL(/\/pay$/);
  assert.equal(orderIn(buyer.url()), first);
  await buyer.getByText('Menunggu Pembayaran').first().waitFor();
  await buyer.getByText('12345678901').first().waitFor();
  const {financials} = (await db.doc('orders/' + first).get()).data();
  await webhook('midtrans_webhook', {order_id: first, transaction_id: randomUUID(), transaction_status: 'settlement', status_code: '200', gross_amount: financials.total.toFixed(2)});
  await buyer.getByText('Pembayaran Berhasil').waitFor();

  // Path 2: through the cart.
  await choose(/\+ Keranjang/, 'Masukkan Keranjang');
  await buyer.goto(ORIGIN + '/cart');
  await buyer.getByRole('button', {name: /^Checkout \(1\)/}).click();
  await buyer.waitForURL(/\/checkout\?.*mode=cart/);
  const second = await order();
  await buyer.goto(ORIGIN + '/orders/' + second);
  await buyer.getByRole('button', {name: /Batal/}).first().click();
  const dialog = buyer.getByRole('dialog');
  await dialog.getByText('Tidak jadi membeli').click();
  await dialog.getByRole('button', {name: /Batalkan/}).click();
  await buyer.getByText(/Dibatalkan/).first().waitFor();
  assert.equal((await db.doc('orders/' + second).get()).get('status'), 'cancelled');

  // The warehouse books the courier from its own phone.
  await staffPage.goto(`${ORIGIN}/seller/orders?tab=to_ship`);
  await staffPage.goto(`${ORIGIN}/seller/orders/${first}`);
  await staffPage.getByText(first).first().waitFor();
  const token = await staffPage.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('firebaseLocalStorageDb');
    request.onsuccess = () => { const all = request.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); all.onsuccess = () => resolve(all.result[0]?.value?.stsTokenManager?.accessToken); };
  }));
  await webhook('biteship_request_pickup', {data: {orderIds: [first]}}, {authorization: 'Bearer ' + token});
  const provider = (await db.doc('orders/' + first).get()).get('shipping.biteship_order_id');
  for (const status of ['picked', 'inTransit', 'delivered']) await webhook('biteship_webhook', {event: 'order.status', order_id: provider, status, courier_waybill_id: ''}, {'X-Zarqa-Biteship-Secret': process.env.BITESHIP_WEBHOOK_SECRET || 'demo-zarqa-biteship-secret'});

  await buyer.goto(ORIGIN + '/orders/' + first);
  await buyer.getByRole('button', {name: /Pesanan Diterima|Selesai/}).first().click();
  const confirm = buyer.getByRole('dialog').getByRole('button').last();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await buyer.getByRole('button', {name: /Nilai|Ulas/}).first().click();
  await buyer.getByPlaceholder('Bagaimana kualitas produk ini?').fill('Bahannya enak.');
  await buyer.getByRole('button', {name: 'Kirim Ulasan'}).click();
  for (let i = 0; ; i++) {
    if ((await db.collection(`products/${product}/reviews`).get()).size === 1) break;
    assert.ok(i < 50, 'the review is stored');
    await delay(200);
  }
  await buyer.goto(`${ORIGIN}/product/${product}`);
  await buyer.getByText('Bahannya enak.').first().waitFor();
  console.log('ok    register, buy now, reopen payment, cart, cancel, receive and review on a phone (' + since() + ')');
  return {email, first, second};
}

async function main() {
  assert.equal(process.env.GCLOUD_PROJECT ?? PROJECT, PROJECT, 'emulators only');
  mkdirSync(SHOTS, {recursive: true});
  const web = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-p', String(PORT)], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: {...process.env, NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT, NEXT_PUBLIC_FIREBASE_API_KEY: 'demo-key', NEXT_PUBLIC_USE_EMULATOR: 'true', GCLOUD_PROJECT: PROJECT},
  });
  const local = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(existsSync);
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_PATH ?? local});
  try {
    for (let i = 0; ; i++) {
      if (await fetch(ORIGIN + '/login').then(r => r.ok, () => false)) break;
      assert.ok(i < 100, 'the web server starts');
      await delay(200);
    }
    const ref = db.collection('products').doc();
    await ref.set({id: ref.id, name: 'Kaos Layar', slug: 'kaos-layar', description: 'Produk contoh.', category: 'Kaos', price: 100000, weight_grams: 200, variants: [{sku: 'LAYAR-M', size: 'M', color: 'Hitam', stock: 10, reserved: 0}], images: [], isActive: true, soldCount: 0, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()});
    const [warehouse, owner] = [await account('gudang', ['warehouse_manager']), await account('owner', ['owner'])];
    const others = ['operations', 'warehouse_staff', 'customer_support', 'catalog_manager', 'marketing', 'finance', 'returns_manager'];
    const [warehousePage, ownerPage, guest] = [await phone(browser, 'gudang'), await phone(browser, 'owner'), await phone(browser, 'tamu')];
    await Promise.all([logIn(warehousePage, warehouse.email), logIn(ownerPage, owner.email)]);
    const bought = await buying(browser, ref.id, warehousePage).catch(async error => { note('buying on a phone', String(error.stack).split('\n').slice(0, 6).join(' | ')); return null; });

    // A guest and a buyer cannot open the Seller Center.
    await guest.goto(ORIGIN + '/seller/orders');
    if (new URL(guest.url()).pathname !== '/login') note('tamu /seller/orders', 'is open to guests');
    const buyerPage = await phone(browser, 'pembeli');
    const buyer = bought ? {email: bought.email} : await account('pembeli');
    await logIn(buyerPage, buyer.email);
    await buyerPage.goto(ORIGIN + '/seller/orders');
    if (new URL(buyerPage.url()).pathname !== '/') note('pembeli /seller/orders', 'is open to buyers');

    const returned = (await db.collection('return_requests').limit(1).get()).docs[0]?.id;
    const anyOrder = bought?.first ?? (await db.collection('orders').limit(1).get()).docs[0]?.id;
    const buyerUid = bought && (await auth.getUserByEmail(bought.email)).uid;
    await db.doc('zarqa_articles/contoh-artikel').set({title: 'Contoh artikel', excerpt: '', body: 'Isi contoh.', coverImage: '', productIds: [], status: 'published', publishAt: new Date(Date.now() - 60000), updatedAt: FieldValue.serverTimestamp()});
    await db.doc('zarqa_storefront/home/campaigns/contoh').set({title: 'Contoh promo', body: 'Isi promo.', cta: 'Lihat', href: '/promo/contoh', startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 86400000), productIds: [ref.id]});
    const fill = path => path === '/promo/[id]' ? '/promo/contoh' : path.replace('/product/[id]', '/product/' + ref.id).replace('/kategori/[slug]', '/kategori/Kaos').replace('/artikel/[slug]', '/artikel/contoh-artikel')
      .replace('/customers/[uid]', '/customers/' + buyerUid).replace('/products/[id]', '/products/' + ref.id).replace('/returns/[id]', '/returns/' + returned)
      .replace(/\/(orders|chat|messages)\/\[(id|orderId)\]/, `/$1/${anyOrder}`);
    const all = routes().map(fill);
    const skipped = all.filter(path => path.includes('[') || path.includes('undefined') || path.includes('null'));
    const open = all.filter(path => !skipped.includes(path));
    const shop = open.filter(path => !path.startsWith('/seller') && path !== '/register' && path !== '/login');
    const seller = open.filter(path => path.startsWith('/seller'));
    const visit = async (page, who, paths) => { for (const path of paths) await look(page, who, path); };
    // Every other role: each page its own menu and header offer must open for it.
    let offers = 0;
    const roleWalk = async role => {
      const page = await phone(browser, role);
      await logIn(page, (await account(role, [role])).email);
      const links = new Map();
      for (const start of ['/seller/menu', '/seller/dashboard']) {
        await look(page, role, start);
        // The menu appears once the role is known; Firestore keeps the network busy for good.
        await page.waitForFunction(() => document.querySelectorAll('a[href^="/seller/"]').length > 1, null, {timeout: 5000}).catch(() => {});
        await delay(500);
        for (const href of await page.locator('a[href^="/seller"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')))) {
          // One of a kind is enough: the same page with another filter or another order adds nothing.
          const path = href.split(/[?#]/)[0];
          const kind = path.replace(/^(\/seller\/(orders|returns|products|messages|customers))\/(?!new|import|search|print-awb|bulk-print|templates)[^/]+/, '$1/one');
          if (!links.has(kind)) links.set(kind, path);
        }
      }
      if (links.size < 2) note(role, 'the menu is empty');
      for (const href of links.values()) await look(page, role, href, true);
      offers += links.size;
      await page.context().close();
    };
    const queue = [...others];
    const roleWalks = () => [1, 2].map(async () => {
      for (let role; (role = queue.shift());) await roleWalk(role).catch(error => note(role, error.message.split('\n')[0]));
    });
    await Promise.all([visit(buyerPage, 'pembeli', shop), visit(guest, 'tamu', shop.filter(path => !/orders|chat|profile/.test(path))), visit(ownerPage, 'owner', seller), visit(warehousePage, 'gudang', seller), ...roleWalks()]);
    // The owner's report must show the same money as the orders behind it.
    const everyOrder = (await db.collection('orders').where('payment.status', '==', 'paid').get()).docs.map(d => d.data());
    const net = everyOrder.filter(o => o.status !== 'cancelled').reduce((sum, o) => sum + o.financials.total, 0);
    const refunds = (await db.collection('zarqa_finance_entries').where('kind', '==', 'refund').get()).docs.reduce((sum, d) => sum + d.get('amount'), 0);
    const day = time => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Jakarta'}).format(time);
    await ownerPage.goto(`${ORIGIN}/seller/finance?from=${day(Date.now() - 86400000)}&to=${day(Date.now())}`);
    const rupiah = value => value.toLocaleString('id-ID');
    const matches = await ownerPage.waitForFunction(([sales, back]) => { const text = document.body.innerText.replace(/\s/g, ' '); return text.includes(sales) && text.includes(back); }, [rupiah(net), rupiah(refunds)], {timeout: 10000}).then(() => true, () => false);
    if (matches) console.log(`ok    the finance page shows Rp${rupiah(net)} net sales and Rp${rupiah(refunds)} refunds, as the orders do`);
    else note('owner /seller/finance', `does not show ${rupiah(net)} and ${rupiah(refunds)}: ${(await ownerPage.locator('main').first().innerText()).slice(0, 300)}`);
    // The refusal check itself must work: these belong to the owner.
    for (const path of ['/seller/users', '/seller/payments', '/seller/audit', '/seller/settings/cod']) {
      await warehousePage.goto(ORIGIN + path);
      await warehousePage.getByText(REFUSAL).first().waitFor({timeout: 10000}).catch(() => note('gudang ' + path, 'is not refused'));
    }
    console.log(`${others.length} other staff roles opened ${offers} menu links`);
    console.log(`${shop.length} shop and ${seller.length} seller routes opened at 390 px; not opened: ${skipped.join(', ') || 'none'}`);
    console.log(`${timings.length} page visits in ${since()}; slowest: ${timings.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([ms, label]) => `${label} ${(ms / 1000).toFixed(1)}s`).join(', ')}`);
    console.log(problems.length ? `${problems.length} problems` : 'ok    every route');
  } finally {
    await browser.close();
    web.kill();
  }
  process.exit(problems.length ? 1 : 0);
}
main().catch(error => { console.error(error); process.exit(1); });

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_ORDERS,
  MAX_SAVED_VIEWS,
  describeOrderQueue,
  parseOrderQueue,
  parseSavedViews,
  removeView,
  saveView,
  withOrderQueue,
} from '../lib/seller/orderFilters';

const params = (search: string) => new URLSearchParams(search);

test('reads combined filters and ignores unknown values', () => {
  assert.deepEqual(parseOrderQueue(params('payment=paid&shipping=pending')), { payment: 'paid', shipping: 'pending' });
  assert.deepEqual(parseOrderQueue(params('shipping=in_transit')), { payment: 'all', shipping: 'in_transit' });
  assert.deepEqual(parseOrderQueue(params('payment=bogus&shipping=nope')), ALL_ORDERS);
});

test('keeps dashboard links that use the old queue parameter', () => {
  assert.deepEqual(parseOrderQueue(params('queue=payment_paid')), { payment: 'paid', shipping: 'all' });
  assert.deepEqual(parseOrderQueue(params('queue=shipping_ready')), { payment: 'all', shipping: 'ready_to_ship' });
  assert.deepEqual(parseOrderQueue(params('queue=unknown')), ALL_ORDERS);
  // New parameters win over an old one left in the URL.
  assert.deepEqual(parseOrderQueue(params('queue=payment_paid&shipping=delivered')), { payment: 'all', shipping: 'delivered' });
});

test('writes only chosen filters to the URL and drops the old parameter', () => {
  const url = withOrderQueue(new URL('https://x.test/seller/orders?queue=payment_paid&page=2'), { payment: 'paid', shipping: 'pending' });
  assert.equal(url.search, '?page=2&payment=paid&shipping=pending');
  assert.equal(withOrderQueue(url, ALL_ORDERS).search, '?page=2');
});

test('describes the active queue', () => {
  assert.equal(describeOrderQueue(ALL_ORDERS), 'Semua pesanan');
  assert.equal(describeOrderQueue({ payment: 'paid', shipping: 'pending' }), 'Lunas · Belum dimulai');
});

test('saved views replace by name, stay bounded and survive bad storage', () => {
  let views = saveView([], ' Siap kirim ', { payment: 'paid', shipping: 'pending' });
  views = saveView(views, 'siap KIRIM', { payment: 'paid', shipping: 'ready_to_ship' });
  assert.deepEqual(views, [{ name: 'siap KIRIM', payment: 'paid', shipping: 'ready_to_ship' }]);
  assert.throws(() => saveView(views, '   ', ALL_ORDERS), /nama/);

  for (let i = 1; i < MAX_SAVED_VIEWS; i += 1) views = saveView(views, `V${i}`, ALL_ORDERS);
  assert.equal(views.length, MAX_SAVED_VIEWS);
  assert.throws(() => saveView(views, 'Satu lagi', ALL_ORDERS), /Maksimal/);
  assert.equal(removeView(views, 'V1').length, MAX_SAVED_VIEWS - 1);

  assert.deepEqual(parseSavedViews(JSON.stringify(views)), views);
  assert.deepEqual(parseSavedViews('not json'), []);
  assert.deepEqual(parseSavedViews('{"name":"x"}'), []);
  assert.deepEqual(
    parseSavedViews(JSON.stringify([{ name: 'ok', payment: 'paid', shipping: 'all' }, { name: 'bad', payment: 'x', shipping: 'all' }, null])),
    [{ name: 'ok', payment: 'paid', shipping: 'all' }],
  );
});

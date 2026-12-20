import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_ORDER_QUEUES, orderQueueHref, queueCountLabel } from '../lib/seller/dashboardQueues';
import { parseOrderQueue } from '../lib/seller/orderFilters';

test('each dashboard card links to the list its count describes', () => {
  for (const queue of DASHBOARD_ORDER_QUEUES) {
    const href = orderQueueHref(queue.filter);
    assert.match(href, /^\/seller\/orders\?/);
    assert.deepEqual(parseOrderQueue(new URL(href, 'http://x.test').searchParams), queue.filter);
  }
  assert.equal(orderQueueHref({ payment: 'paid', shipping: 'pending' }), '/seller/orders?payment=paid&shipping=pending');
});

test('count labels distinguish loading, failure and numbers', () => {
  assert.equal(queueCountLabel(undefined), 'Menghitung…');
  assert.equal(queueCountLabel(null), 'Jumlah belum dapat dimuat');
  assert.equal(queueCountLabel(1250), '1.250 pesanan');
  assert.equal(queueCountLabel(0, 'retur'), '0 retur');
});

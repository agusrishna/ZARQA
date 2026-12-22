import assert from 'node:assert/strict';
import test from 'node:test';
import { canPrintLabel, canRequestPickup } from '../lib/seller/bulkActions';
import type { Order } from '../lib/types/order';
import { processPickupBatch } from '../lib/shipping/pickupBatch';
import { pickupRefusal, refusalFromIssue } from '../lib/shipping/pickupRefusal';

function order(overrides: {
  payment?: Partial<Order['payment']>;
  shipping?: Partial<Order['shipping']>;
  status?: Order['status'];
} = {}): Order {
  return {
    id: 'order-1', status: overrides.status ?? 'paid',
    payment: { method: 'midtrans', status: 'paid', ...overrides.payment },
    shipping: {
      status: 'pending', courier: 'local', courier_service: 'standard',
      customer_name: 'Test', phone: '0800000000',
      address: { province: '', city: '', district: '', district_id: '', postalCode: '', detail: '' },
      ...overrides.shipping,
    },
  } as Order;
}

test('pickup selection follows the unpaid, claimed, and already-booked boundaries', () => {
  assert.equal(canRequestPickup(order()), true);
  assert.equal(canRequestPickup(order({ payment: { status: 'pending' } })), false);
  assert.equal(canRequestPickup(order({ status: 'shipped' })), false);
  assert.equal(canRequestPickup(order({ shipping: { pickup_state: 'requesting' } })), false);
  assert.equal(canRequestPickup(order({ shipping: { pickup_state: 'review' } })), false);
  assert.equal(canRequestPickup(order({ shipping: { biteship_order_id: 'shipment-1' } })), false);
  const unanswered = { pickup_state: 'review' as const, pickup_started_at: { seconds: 1 } };
  assert.equal(canRequestPickup(order({ shipping: unanswered })), true);
  assert.equal(canRequestPickup(order({ shipping: { ...unanswered, biteship_order_id: 'shipment-1' } })), false);
});

test('a refused pickup tells staff what to do', () => {
  assert.match(pickupRefusal(40002028), /COD/);
  assert.match(pickupRefusal(40002015), /alamat/);
  assert.match(pickupRefusal(40002006), /40002006/);
  assert.match(refusalFromIssue('refused_40002070') ?? '', /Belum ada kurir.*diaktifkan/);
  assert.equal(refusalFromIssue('review'), null);
});

test('label selection requires a recorded shipment and waybill', () => {
  const printable = order({
    status: 'shipped',
    shipping: { status: 'in_transit', biteship_order_id: 'shipment-1', waybill_number: 'AWB-1' },
  });
  assert.equal(canPrintLabel(printable), true);
  assert.equal(canRequestPickup(printable), false);
  assert.equal(canPrintLabel(order({ shipping: { status: 'ready_to_ship', waybill_number: 'AWB-1' } })), false);
  assert.equal(canPrintLabel(order({ shipping: { status: 'ready_to_ship', biteship_order_id: 'shipment-1' } })), false);
  assert.equal(canPrintLabel(order({ status: 'cancelled', shipping: printable.shipping })), false);
  assert.equal(canPrintLabel(order({ shipping: { ...printable.shipping, provider_status: 'return_in_transit' } })), false);
  assert.equal(canPrintLabel(order({ shipping: { ...printable.shipping, biteship_order_id: 'bad/id' } })), false);
});

test('pickup batches keep successful orders and per-order issues', async () => {
  const calls: string[][] = [];
  const outcome = await processPickupBatch(['a', 'b', 'c', 'd'], async (ids) => {
    calls.push(ids);
    return ids[0] === 'a'
      ? { results: [{ orderId: 'a', waybill_number: 'AWB-A' }, { orderId: 'c', waybill_number: 'AWB-C' }], issues: [{ orderId: 'b', code: 'review' }] }
      : { results: [{ orderId: 'd', waybill_number: 'AWB-D' }], issues: [] };
  });
  assert.deepEqual(calls, [['a', 'b', 'c'], ['d']]);
  assert.deepEqual(outcome.results.map((item) => item.orderId), ['a', 'c', 'd']);
  assert.deepEqual(outcome.issues, [{ orderId: 'b', code: 'review' }]);
  assert.deepEqual(outcome.unconfirmed, []);
  assert.deepEqual(outcome.notAttempted, []);
  assert.equal(outcome.interrupted, false);
});

test('a lost response preserves earlier successes and never sends later chunks', async () => {
  const calls: string[][] = [];
  const outcome = await processPickupBatch(['a', 'b', 'c', 'd', 'e', 'f', 'g'], async (ids) => {
    calls.push(ids);
    if (ids[0] === 'd') throw new Error('connection dropped');
    return { results: ids.map((orderId) => ({ orderId, waybill_number: 'AWB' })) };
  });
  assert.deepEqual(calls, [['a', 'b', 'c'], ['d', 'e', 'f']]);
  assert.deepEqual(outcome.results.map((item) => item.orderId), ['a', 'b', 'c']);
  assert.deepEqual(outcome.unconfirmed, ['d', 'e', 'f']);
  assert.deepEqual(outcome.notAttempted, ['g']);
  assert.equal(outcome.interrupted, true);
});

test('an order omitted from the server response remains unconfirmed', async () => {
  const outcome = await processPickupBatch(['a', 'b'], async () => ({ results: [{ orderId: 'a', waybill_number: 'AWB' }] }));
  assert.deepEqual(outcome.unconfirmed, ['b']);
});

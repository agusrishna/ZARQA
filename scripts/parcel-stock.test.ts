import assert from 'node:assert/strict';
import test from 'node:test';
import { canDecideParcelStock, canRefundShipment } from '../lib/shipping/status';
import type { Order } from '../lib/types/order';

type Shape = Pick<Order, 'status' | 'payment' | 'shipping'>;
const base = (shipping: Partial<Order['shipping']>, status = 'cancelled'): Shape => ({
  status, payment: { status: 'paid' }, shipping: { status: 'cancelled', provider_status: 'returned', ...shipping },
} as unknown as Shape);
const refund = { action: 'refund' as const, note: 'x', by: 'o', at: 1 };

// Mirrors functions/tests/test_parcel_return.py.
test('stock decision opens only after a refund for a parcel that came back', () => {
  assert.equal(canDecideParcelStock(base({ followup: refund })), true);
  assert.equal(canDecideParcelStock(base({ followup: refund, parcel_stock: 'restocked' })), false);
  assert.equal(canDecideParcelStock(base({ followup: refund, provider_status: 'disposed' })), false);
  assert.equal(canDecideParcelStock(base({ followup: { ...refund, action: 'reship' } })), false);
  assert.equal(canDecideParcelStock(base({}, 'paid')), false);
  assert.equal(canRefundShipment(base({ followup: refund })), false);
});

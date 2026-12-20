import assert from 'node:assert/strict';
import test from 'node:test';
import { needsPreparationReview } from '../lib/seller/orderAttention';
import type { Order } from '../lib/types/order';

const now = 200_000;

function order(overrides: {
  paidAt?: number;
  paymentStatus?: Order['payment']['status'];
  shippingStatus?: Order['shipping']['status'];
  pickupState?: Order['shipping']['pickup_state'];
  status?: Order['status'];
} = {}): Pick<Order, 'status' | 'payment' | 'shipping'> {
  return {
    status: overrides.status ?? 'paid',
    payment: { method: 'midtrans', status: overrides.paymentStatus ?? 'paid', paid_at: overrides.paidAt },
    shipping: { courier: 'jne', courier_service: 'reg', customer_name: 'Budi', phone: '1',
      address: { province: '', city: '', district: '', district_id: '', postalCode: '', detail: '' },
      status: overrides.shippingStatus ?? 'pending', pickup_state: overrides.pickupState },
  };
}

test('flags paid orders left unprepared for a full day', () => {
  assert.equal(needsPreparationReview(order({ paidAt: now - 86_399 }), now), false);
  assert.equal(needsPreparationReview(order({ paidAt: now - 86_400 }), now), true);
});

test('does not flag unpaid, shipped, closed, or undated orders', () => {
  assert.equal(needsPreparationReview(order({ paidAt: now - 100_000, paymentStatus: 'pending' }), now), false);
  assert.equal(needsPreparationReview(order({ paidAt: now - 100_000, shippingStatus: 'ready_to_ship' }), now), false);
  assert.equal(needsPreparationReview(order({ paidAt: now - 100_000, status: 'cancelled' }), now), false);
  assert.equal(needsPreparationReview(order({ paidAt: now - 100_000, status: 'processing' }), now), false);
  assert.equal(needsPreparationReview(order({ paidAt: now - 100_000, pickupState: 'requesting' }), now), false);
  assert.equal(needsPreparationReview(order(), now), false);
});

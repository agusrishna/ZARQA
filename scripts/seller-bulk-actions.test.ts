import assert from 'node:assert/strict';
import test from 'node:test';
import { canPrintLabel, canRequestPickup } from '../lib/seller/bulkActions';
import type { Order } from '../lib/types/order';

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

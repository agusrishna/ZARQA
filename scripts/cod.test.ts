import assert from 'node:assert/strict';
import test from 'node:test';
import { COD_DEFAULTS, acceptedAt, canCancelCod, canShip, cleanCodSettings, codBlocked, codFee, validCodSettings } from '../lib/payment/cod';
import { lastPaymentChannel, paymentChannel } from '../lib/payment/channels';
import { amountsReconcile } from '../lib/orders/amounts';
import { refundEstimate } from '../lib/returns/claim';
import { canPrintLabel, canRequestPickup } from '../lib/seller/bulkActions';
import { needsPreparationReview } from '../lib/seller/orderAttention';
import { orderNote } from '../lib/seller/orderTabs';
import { orderToResiView } from '../lib/seller/orderResiLabel';
import { summarizePaidOrders } from '../lib/seller/financeSummary';
import { canDecideParcelStock, canRefundShipment } from '../lib/shipping/status';
import type { Order } from '../lib/types/order';

const order = {
  id: 'ORD-1', status: 'paid', items: [{ quantity: 2, price_at_purchase: 100000, name: 'Baju', color: 'Biru', size: 'S', sku: 'S' }],
  financials: { subtotal: 200000, shipping_fee: 15000, cod_fee: 5375, total: 220375 },
  payment: { method: 'cod', status: 'cod', confirmed_at: { seconds: 1000 } },
  shipping: { status: 'pending', courier: 'jne', courier_service: 'reg' },
} as unknown as Order;
const change = (patch: object, shipping: object = {}, payment: object = {}) =>
  ({ ...order, ...patch, shipping: { ...order.shipping, ...shipping }, payment: { ...order.payment, ...payment } }) as Order;

// Same numbers as test_handling_fee_is_part_of_the_total_and_never_of_the_goods in functions/tests/test_cod.py.
test('the fee matches the server and stays out of the goods refund', () => {
  assert.equal(codFee(215000, { ...COD_DEFAULTS, feePermille: 25 }), 5375);
  assert.equal(codFee(215000, COD_DEFAULTS), 0);
  assert.ok(amountsReconcile(order.financials));
  assert.equal(refundEstimate(order, [{ index: 0, quantity: 2 }], 'changed_mind'), 200000);
  assert.equal(refundEstimate(order, [{ index: 0, quantity: 2 }], 'damaged'), 220375);
});

test('COD stays off until the owner saves valid rules', () => {
  assert.deepEqual(cleanCodSettings(undefined), COD_DEFAULTS);
  assert.deepEqual(cleanCodSettings({ enabled: 'yes', maxTotal: 99_000_000, feePermille: 2.5 }), COD_DEFAULTS);
  assert.ok(!validCodSettings({ ...COD_DEFAULTS, maxTotal: 15_000_001 }));
});

test('checkout says why COD cannot be picked', () => {
  const ok = { total: 220375, preorder: false, courierCod: true };
  assert.equal(codBlocked(COD_DEFAULTS, ok), null);
  assert.match(codBlocked(COD_DEFAULTS, { ...ok, total: 5_000_001 })!, /5\.000\.000/);
  assert.match(codBlocked(COD_DEFAULTS, { ...ok, preorder: true })!, /Pre-Order/);
  assert.match(codBlocked(COD_DEFAULTS, { ...ok, courierCod: false })!, /tidak melayani/);
  assert.match(codBlocked(COD_DEFAULTS, { ...ok, courierCod: null })!, /Pilih ekspedisi/);
});

test('COD is remembered as a choice but is never a Midtrans channel', () => {
  assert.equal(lastPaymentChannel({ getItem: () => 'cod' }), 'cod');
  assert.equal(paymentChannel('cod'), null);
});

test('an accepted COD order ships like a paid one', () => {
  assert.ok(canShip(order) && canRequestPickup(order));
  assert.ok(!canShip(change({ status: 'cancelled' })));
  assert.ok(canPrintLabel(change({ status: 'processing' }, { status: 'ready_to_ship', biteship_order_id: 'b1', waybill_number: 'R1' })));
  assert.deepEqual(acceptedAt(order), { seconds: 1000 });
  assert.ok(needsPreparationReview(order, 1000 + 25 * 3600) && !needsPreparationReview(order, 1000 + 3600));
  assert.match(orderNote(order, 1100).text, /^Atur pengiriman sebelum/);
});

test('cancelling closes once shipping is arranged', () => {
  assert.ok(canCancelCod(order));
  assert.ok(!canCancelCod(change({}, { pickup_state: 'requesting' })));
  assert.ok(!canCancelCod(change({}, { previous_shipments: [{}] })));
  assert.ok(!canCancelCod(change({}, {}, { status: 'paid' })));
});

test('a refused parcel is followed up without a refund', () => {
  const back = change({ status: 'shipped' }, { status: 'cancelled', provider_status: 'returned' });
  assert.ok(canRefundShipment(back));
  assert.match(orderNote(back, 0).text, /batalkan/);
  const dropped = change({ status: 'cancelled' }, { provider_status: 'returned', followup: { action: 'refund' } }, { status: 'failed' });
  assert.ok(canDecideParcelStock(dropped));
  assert.match(orderNote(dropped, 0).text, /tidak ada uang/);
  assert.match(orderNote(change({ status: 'cancelled', cancellation: { by: 'seller', reason: 'Alamat' } }, {}, { status: 'failed' }), 0).text, /toko: Alamat/);
});

test('the label tells the courier what to collect, also after delivery', () => {
  for (const status of ['cod', 'paid']) {
    const view = orderToResiView(change({}, {}, { status }), null);
    assert.equal(view.cod, true);
    assert.match(view.codNote, /220\.375/);
  }
});

test('finance separates money Biteship pays out', () => {
  const paid = change({ status: 'completed' }, {}, { status: 'paid', paid_at: { seconds: 1766000000 } });
  const online = { ...paid, financials: { subtotal: 50000, shipping_fee: 0, total: 50000 }, payment: { ...paid.payment, method: 'midtrans' } } as Order;
  const { paid: totals } = summarizePaidOrders([paid, online], { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual([totals.total, totals.codTotal, totals.codFee], [270375, 220375, 5375]);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { amountsReconcile, orderAmountLines } from '../lib/orders/amounts';

test('lists shipping and only the discounts that apply, in checkout order', () => {
  assert.deepEqual(orderAmountLines({ subtotal: 100000, shipping_fee: 15000, total: 115000 }),
    [{ label: 'Ongkir', amount: 15000 }]);
  assert.deepEqual(orderAmountLines({ subtotal: 150000, shipping_fee: 15000, discount: 13000, bundle_discount: 20000,
    points_discount: 2000, total: 130000 }).map((line) => [line.label, line.amount]),
  [['Ongkir', 15000], ['Paket hemat', -20000], ['Diskon voucher', -13000], ['Poin', -2000]]);
});

test('the lines add up to the stored total', () => {
  assert.equal(amountsReconcile({ subtotal: 150000, shipping_fee: 15000, discount: 13000, bundle_discount: 20000,
    points_discount: 2000, total: 130000 }), true);
  assert.equal(amountsReconcile({ subtotal: 150000, shipping_fee: 15000, discount: 13000, total: 130000 }), false);
});

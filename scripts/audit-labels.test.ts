import assert from 'node:assert/strict';
import test from 'node:test';
import { actionLabel, parseTarget, targetHref, targetLabel } from '../lib/seller/auditLabels';

test('labels with fallbacks', () => {
  assert.equal(actionLabel('return_approved'), 'Menyetujui retur');
  assert.equal(actionLabel('new_thing'), 'new_thing');
  assert.equal(targetLabel('product_cost'), 'HPP produk');
});

test('targets and links', () => {
  assert.equal(parseTarget('voucher'), 'voucher');
  assert.equal(parseTarget('orders'), null);
  assert.equal(targetHref('product_cost', 'p1'), '/seller/products/p1/edit');
  assert.equal(targetHref('order', 'ORD-1'), '/seller/orders/ORD-1');
  assert.equal(targetHref('unknown', 'x'), null);
});

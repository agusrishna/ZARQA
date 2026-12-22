import assert from 'node:assert/strict';
import test from 'node:test';
import { scopeLabel, voucherBase } from '../lib/vouchers/scope';

// Same cases as functions/tests/test_voucher_scope.py so both sides agree.
const lines = [
  { productId: 'A', sku: 'M', quantity: 1, price: 100000 }, { productId: 'A', sku: 'S', quantity: 1, price: 90000 }, { productId: 'B', sku: 'K', quantity: 2, price: 50000 },
];
const only = (productId: string, skus?: string[]) => ({ productId, name: productId, ...(skus ? { skus } : {}) });

test('a voucher counts the cart, products or variants', () => {
  assert.equal(voucherBase({}, lines, 20000), 270000);
  assert.equal(voucherBase({ scope: [only('A')] }, lines), 190000);
  assert.equal(voucherBase({ scope: [only('A', ['M'])] }, lines), 100000);
  assert.equal(voucherBase({ scope: [only('A', ['M']), only('B')] }, lines), 200000);
  assert.equal(voucherBase({ scope: [only('Z')] }, lines), 0);
  assert.equal(voucherBase({ scope: [only('A', ['M'])] }, lines, 20000), 100000 - 6897);
  assert.equal(voucherBase({ scope: [only('A')] }, []), 0);
});

test('the label names what it is for', () => {
  assert.equal(scopeLabel({}), null);
  assert.equal(scopeLabel({ scope: [only('Gamis', ['M', 'L']), only('B')] }), 'Khusus Gamis (2 varian) +1 produk');
});

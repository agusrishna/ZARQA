import assert from 'node:assert/strict';
import test from 'node:test';
import { deadStock, lastSales, tiedUpValue } from '../lib/seller/deadStock';

const now = 1_766_300_000;
const day = 86400;

test('last sale ignores cancelled orders and empty lines', () => {
  const last = lastSales([
    { status: 'paid', paidAtSeconds: now - 10 * day, items: [{ productId: 'a', quantity: 1 }] },
    { status: 'completed', paidAtSeconds: now - 5 * day, items: [{ productId: 'a', quantity: 2 }, { productId: 'b', quantity: 0 }] },
    { status: 'cancelled', paidAtSeconds: now - 1 * day, items: [{ productId: 'c', quantity: 1 }] },
  ]);
  assert.deepEqual(last, { a: now - 5 * day });
});

test('dead stock skips new, sold-out and recently sold products', () => {
  const v = (stock: number) => ({ stock });
  const products = [
    { id: 'sold', name: 'Sold', price: 1, createdAtSeconds: now - 200 * day, variants: [v(5)] },
    { id: 'idle', name: 'Idle', price: 1, createdAtSeconds: now - 200 * day, variants: [v(3), v(4)] },
    { id: 'never', name: 'Never', price: 1, createdAtSeconds: now - 200 * day, variants: [v(2)] },
    { id: 'new', name: 'New', price: 1, createdAtSeconds: now - 5 * day, variants: [v(9)] },
    { id: 'empty', name: 'Empty', price: 1, variants: [v(0)] },
  ];
  const last = { sold: now - 10 * day, idle: now - 45 * day };
  const dead = deadStock(products, last, now, 30);
  assert.deepEqual(dead.map((p) => [p.id, p.units, p.daysIdle]), [['idle', 7, 45], ['never', 2, null]]);
  assert.deepEqual(deadStock(products, last, now, 60).map((p) => p.id), ['never']);
  assert.deepEqual(tiedUpValue(dead, { idle: 50000 }), { value: 350000, missing: 1 });
});

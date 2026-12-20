import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_LOW_STOCK, cleanThreshold, daysLeft, rankLowStock } from '../lib/seller/lowStock';

test('threshold matches what Functions accept', () => {
  assert.equal(cleanThreshold(0), 0);
  assert.equal(cleanThreshold(50), 50);
  for (const bad of [undefined, null, -1, 51, 2.5, '5', true]) assert.equal(cleanThreshold(bad), DEFAULT_LOW_STOCK);
});

test('ranks best sellers first, then what is closest to running out', () => {
  const rows = rankLowStock([
    { productId: 'p1', name: 'Gamis', variants: [
      { sku: 'A', size: 'M', color: 'Hitam', available: 2 },
      { sku: 'B', size: 'L', color: 'Hitam', available: 0 },
    ], sales30: { A: 9, B: 1 } },
    { productId: 'p2', name: 'Khimar', variants: [{ sku: 'C', size: '', color: 'Navy', available: 1 }], sales30: { C: 1 } },
    { productId: 'p3', name: '', variants: [{ sku: 'D', size: '', color: '', available: 3 }] },
  ]);
  assert.deepEqual(rows.map((row) => row.sku), ['A', 'B', 'C', 'D']);
  assert.equal(rows[0].label, 'Hitam M');
  assert.equal(rows[3].name, 'p3');
  assert.equal(rows[3].label, 'D');
  assert.equal(rows[3].sold, undefined);
});

test('estimates days left from the 30-day pace', () => {
  assert.equal(daysLeft(3, 30), 3);
  assert.equal(daysLeft(2, 9), 6);
  assert.equal(daysLeft(5, 0), undefined);
  assert.equal(daysLeft(5, undefined), undefined);
});

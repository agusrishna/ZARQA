import assert from 'node:assert/strict';
import test from 'node:test';
import { previewCount } from '../lib/seller/stockCount';

const variants = [
  { sku: 'A', size: 'M', color: 'Hitam', stock: 10, reserved: 2 },
  { sku: 'B', size: 'L', color: 'Hitam', stock: 5, reserved: 0 },
  { sku: 'C', size: 'S', color: 'Navy', stock: 3, reserved: 3 },
];

test('counts only filled fields and lists the stock that changes', () => {
  const preview = previewCount(variants, { A: '8', B: '5', C: '' });
  assert.equal(preview.error, undefined);
  assert.deepEqual(preview.counts, [{ sku: 'A', counted: 8 }, { sku: 'B', counted: 5 }]);
  assert.deepEqual(preview.changes, [{ sku: 'A', before: 10, counted: 8, difference: -2 }]);
});

test('refuses counts below reserved units and non-integers', () => {
  assert.match(previewCount(variants, { A: '1' }).error ?? '', /sudah dipesan \(2\)/);
  for (const bad of ['-1', '2.5', 'abc', '100001']) {
    assert.match(previewCount(variants, { B: bad }).error ?? '', /angka bulat/);
  }
  assert.equal(previewCount(variants, { C: '3' }).error, undefined);
});

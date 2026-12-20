import assert from 'node:assert/strict';
import test from 'node:test';
import { describeChange, reasonLabel } from '../lib/seller/stockHistory';

test('labels fall back for unknown reasons', () => {
  assert.equal(reasonLabel('sold'), 'Terjual');
  assert.equal(reasonLabel('mystery'), 'Penyesuaian sistem');
});

test('describes only what changed and what is available', () => {
  assert.equal(describeChange({ stockBefore: 10, stockAfter: 8, reservedBefore: 2, reservedAfter: 0 }), 'Stok 10 → 8 · dipesan 2 → 0 · tersedia 8');
  assert.equal(describeChange({ stockBefore: 5, stockAfter: 5, reservedBefore: 0, reservedAfter: 2 }), 'dipesan 0 → 2 · tersedia 3');
});

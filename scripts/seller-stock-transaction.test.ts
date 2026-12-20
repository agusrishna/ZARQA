import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileVariants, StockEditConflict } from '../lib/seller/reconcileVariants';
import type { ProductVariant } from '../lib/types/product';

const original: ProductVariant = { sku: 'DRESS-S', size: 'S', color: 'black', stock: 5, reserved: 0 };

test('product text edit preserves a new checkout reservation', () => {
  const latest = { ...original, stock: 5, reserved: 2 };
  assert.deepEqual(reconcileVariants([original], [{ ...original, color: 'navy' }], [latest]), [
    { ...latest, color: 'navy' },
  ]);
});

test('unchanged stock follows a completed sale and cannot restore sold units', () => {
  const latest = { ...original, stock: 4, reserved: 0 };
  assert.deepEqual(reconcileVariants([original], [original], [latest])[0].stock, 4);
});

test('stock edits reject concurrent sales and reservations exceeding new stock', () => {
  assert.throws(
    () => reconcileVariants([original], [{ ...original, stock: 3 }], [{ ...original, stock: 4 }]),
    StockEditConflict,
  );
  assert.throws(
    () => reconcileVariants([original], [{ ...original, stock: 1 }], [{ ...original, reserved: 2 }]),
    StockEditConflict,
  );
});

test('explicit stock adjustment retains active reservations', () => {
  const latest = { ...original, reserved: 2 };
  assert.deepEqual(reconcileVariants([original], [{ ...original, stock: 8 }], [latest]), [
    { ...latest, stock: 8 },
  ]);
});

test('new SKU cannot replace an existing SKU or duplicate another variant', () => {
  assert.throws(() => reconcileVariants([original], [{ ...original, sku: 'DRESS-M' }], [original]), StockEditConflict);
  assert.throws(() => reconcileVariants([], [original, original], []), StockEditConflict);
});

test('concurrently added variants stay in the product', () => {
  const added = { ...original, sku: 'DRESS-M', size: 'M' };
  assert.deepEqual(reconcileVariants([original], [original], [original, added]), [original, added]);
});

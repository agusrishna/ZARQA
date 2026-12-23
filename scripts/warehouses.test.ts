import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWarehouse, placeStock } from '../lib/seller/warehouses';

test('extra warehouse units never exceed the stock', () => {
  const variants = [{ sku: 'A', size: 'M', color: 'Hitam', stock: 5, reserved: 1 }];
  const placed = placeStock(variants, { A: { w1: 3, w2: 2 } });
  assert.deepEqual('variants' in placed && placed.variants[0].at, { w1: 3, w2: 2 });
  assert.ok('error' in placeStock(variants, { A: { w1: 6 } }));
  assert.ok('error' in placeStock(variants, { A: { w1: -1 } }));
});

test('a warehouse needs a full address', () => {
  const draft = { name: 'Bandung', originName: 'Admin', originPhone: '081234567890', originAddress: 'Jl. Contoh 1', originAreaId: 'A1', originAreaLabel: 'Ciwidey' };
  assert.ok('warehouse' in parseWarehouse(draft, null, 'abcd1234'));
  assert.ok('error' in parseWarehouse({ ...draft, originAreaId: '' }, null, 'abcd1234'));
});

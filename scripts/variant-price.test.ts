import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceRange, variantPrice } from '../lib/product/variantPrice';
import { effectivePrice, priceTag } from '../lib/product/flashSale';
import { validateProductForSale } from '../lib/seller/validateProduct';
import { reconcileVariants } from '../lib/seller/reconcileVariants';

const v = (sku: string, price?: number) => ({ sku, size: sku, color: 'Hitam', stock: 1, reserved: 0, ...(price !== undefined ? { price } : {}) });

test('a variant price overrides the product price only when valid', () => {
  assert.equal(variantPrice({ price: 168000 }, { price: 194000 }), 194000);
  assert.equal(variantPrice({ price: 168000 }, {}), 168000);
  assert.equal(variantPrice({ price: 168000 }, null), 168000);
  for (const bad of [0, -1, 1.5, NaN]) assert.equal(variantPrice({ price: 168000 }, { price: bad }), 168000);
});

test('price range spans the product and variant prices', () => {
  assert.deepEqual(priceRange({ price: 168000, variants: [v('S'), v('XXL', 194000)] }), { min: 168000, max: 194000 });
  assert.deepEqual(priceRange({ price: 99000, variants: [] }), { min: 99000, max: 99000 });
});

test('a live flash sale undercuts every variant; otherwise the variant pays its price', () => {
  const now = Date.now();
  const flashSale = { id: 'f', price: 150000, startsAt: now - 1000, endsAt: now + 1000, quota: 5, sold: 0 };
  assert.equal(effectivePrice({ price: 168000, flashSale }, now, { price: 194000 }), 150000);
  assert.equal(effectivePrice({ price: 168000 }, now, { price: 194000 }), 194000);
  assert.equal(priceTag({ price: 168000, flashSale }, now, { price: 194000 }).strike, 194000);
});

test('variant prices must not fall below the product price', () => {
  const draft = { name: 'A', category: 'Gamis', price: 168000, compareAtPrice: 0, weight: 600 };
  assert.equal(validateProductForSale({ ...draft, variants: [v('S'), v('XXL', 194000)] }), null);
  assert.match(validateProductForSale({ ...draft, variants: [v('S', 150000)] }) ?? '', /Harga varian/);
});

test('saving keeps, sets and clears variant prices', () => {
  const initial = [v('S', 170000), v('M')];
  const merged = reconcileVariants(initial, [v('S'), v('M', 180000), v('L', 190000)], initial);
  assert.deepEqual(merged.map(x => [x.sku, x.price]), [['S', undefined], ['M', 180000], ['L', 190000]]);
  assert.ok(!('price' in merged[0]));
});

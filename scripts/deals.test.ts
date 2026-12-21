import assert from 'node:assert/strict';
import test from 'node:test';
import { dealItem, hematBlock, soldLabel, tabItems } from '../lib/deals/sections';
import type { Product } from '../lib/types/product';

const NOW = Date.parse('2026-12-21T05:00:00Z');
const product = (id: string, extra: Partial<Product>): Product => ({
  id, name: id, slug: id, description: '', category: 'gamis', price: 200000, weight_grams: 500, variants: [],
  images: [], isActive: true, soldCount: 0, createdAt: 0, updatedAt: 0, ...extra,
});

test('live flash sales lead the top block with the soonest end', () => {
  const items = [
    product('a', { flashSale: { id: 'f', price: 100000, startsAt: NOW - 1000, endsAt: NOW + 3600_000, quota: 10, sold: 0 } }),
    product('b', { flashSale: { id: 'g', price: 150000, startsAt: NOW - 1000, endsAt: NOW + 600_000, quota: 10, sold: 0 } }),
    product('c', { compareAtPrice: 400000 }),
  ].map(p => dealItem(p, NOW));
  const block = hematBlock(items);
  assert.equal(block.kind, 'flash');
  assert.deepEqual(block.items.map(i => i.product.id), ['a', 'b']);
  assert.equal(block.endsAtMs, NOW + 600_000);
});

test('without a flash sale the deepest discounts show', () => {
  const items = [product('a', { compareAtPrice: 250000 }), product('b', { compareAtPrice: 400000 }), product('c', {})]
    .map(p => dealItem(p, NOW));
  const block = hematBlock(items);
  assert.equal(block.kind, 'discount');
  assert.deepEqual(block.items.map(i => i.product.id), ['b', 'a']);
});

test('tabs sort by discount, by price, and filter by category', () => {
  const items = [
    product('cheap', { price: 90000, category: 'hijab' }),
    product('deal', { compareAtPrice: 400000, soldCount: 3 }),
    product('popular', { soldCount: 500, ratingAvg: 5 }),
  ].map(p => dealItem(p, NOW));
  assert.deepEqual(tabItems(items, 'diskon').map(i => i.product.id), ['deal']);
  assert.equal(tabItems(items, 'harga')[0].product.id, 'cheap');
  assert.equal(tabItems(items, 'rekomendasi')[0].product.id, 'popular');
  assert.deepEqual(tabItems(items, 'cat:hijab').map(i => i.product.id), ['cheap']);
});

test('sold counts read like Shopee', () => {
  assert.equal(soldLabel(83), '83');
  assert.equal(soldLabel(7250), '7,2RB+');
});

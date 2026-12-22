import assert from 'node:assert/strict';
import test from 'node:test';
import { feedProducts, flashItems, homeCategories } from '../lib/storefront/homeView';
import type { Product } from '../lib/types/product';

const p = (id: string, over: Partial<Product> = {}): Product => ({
  id, name: id, slug: id, description: '', category: 'Kaos', price: 100_000, weight_grams: 1, images: [`/${id}.jpg`], isActive: true, soldCount: 0, createdAt: 0, updatedAt: 0,
  variants: [{ sku: id, size: 'M', color: 'Hitam', stock: 5, reserved: 0 }], ...over,
});

test('categories are sorted and use the best seller that has a picture', () => {
  const rows = homeCategories([p('a', { soldCount: 1 }), p('b', { soldCount: 9 }), p('c', { soldCount: 99, images: [] }), p('d', { category: 'Celana Panjang' }), p('e', { category: '' })]);
  assert.deepEqual(rows, [{ name: 'Celana Panjang', href: '/kategori/celana-panjang', image: '/d.jpg' }, { name: 'Kaos', href: '/kategori/kaos', image: '/b.jpg' }]);
});

test('a flash sale shows only while it runs and has quota', () => {
  const sale = (over: object) => ({ flashSale: { id: 'f', price: 80_000, startsAt: 100, endsAt: 200, quota: 10, sold: 3, ...over } });
  const rows = [p('late', sale({ endsAt: 300 })), p('soon', sale({})), p('gone', sale({ sold: 10 })), p('next', sale({ startsAt: 180 })), p('none')];
  assert.deepEqual(flashItems(rows, 150).map((i) => [i.product.id, i.sold, i.quota]), [['soon', 3, 10], ['late', 3, 10]]);
  assert.deepEqual(flashItems(rows, 300), []);
});

test('feed tabs rank differently and keep sold-out products last', () => {
  const out = p('out', { soldCount: 999, createdAt: 9, variants: [{ sku: 'x', size: 'M', color: 'A', stock: 2, reserved: 2 }] });
  const rows = [p('new', { createdAt: 8, soldCount: 1 }), p('sold', { soldCount: 50, createdAt: 1 }), p('loved', { soldCount: 40, ratingAvg: 5, createdAt: 2 }), out];
  const ids = (tab: Parameters<typeof feedProducts>[1]) => feedProducts(rows, tab).map((r) => r.id);
  assert.deepEqual(ids('rekomendasi'), ['loved', 'sold', 'new', 'out']);
  assert.deepEqual(ids('terlaris'), ['sold', 'loved', 'new', 'out']);
  assert.deepEqual(ids('terbaru'), ['new', 'loved', 'sold', 'out']);
});

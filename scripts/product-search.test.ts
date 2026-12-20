import assert from 'node:assert/strict';
import test from 'node:test';
import { normalize, parseSearchPage, parseSearchSort, relevance, searchHref, searchProducts } from '../lib/product/search';
import type { Product } from '../lib/types/product';

function product(id: string, overrides: Partial<Product>): Product {
  return {
    id, name: id, slug: id, description: '', category: 'Atasan', price: 100000, weight_grams: 200,
    variants: [], images: [], isActive: true, soldCount: 0, createdAt: 0, updatedAt: 0, ...overrides,
  };
}

const catalog = [
  product('kemeja', { name: 'Kemeja Linen Pria', category: 'Kemeja', price: 189000, soldCount: 40, createdAt: 300,
    variants: [{ sku: 'k1', size: 'M', color: 'Hijau Zamrud', stock: 3, reserved: 0 }] }),
  product('gamis', { name: 'Gamis Katun Café', category: 'Gamis', price: 259000, soldCount: 90, createdAt: 100,
    description: 'Bahan katun adem untuk kemeja dan gamis harian.', ratingAvg: 4.8, ratingCount: 12 }),
  product('celana', { name: 'Celana Kulot', category: 'Bawahan', price: 149000, soldCount: 5, createdAt: 200,
    variants: [{ sku: 'c1', size: 'L', color: 'Hitam', stock: 1, reserved: 0 }], ratingAvg: 4.8, ratingCount: 30 }),
];
const ids = (list: Product[]) => list.map((p) => p.id);

test('normalizes case, accents and punctuation', () => {
  assert.equal(normalize('  Café-Latte!!  KEMEJA '), 'cafe latte kemeja');
});

test('ranks name matches above description matches', () => {
  assert.deepEqual(ids(searchProducts(catalog, 'kemeja', 'relevance')), ['kemeja', 'gamis']);
});

test('every word must match, across fields', () => {
  assert.deepEqual(ids(searchProducts(catalog, 'linen hijau', 'relevance')), ['kemeja']);
  assert.deepEqual(ids(searchProducts(catalog, 'linen hitam', 'relevance')), []);
});

test('tolerates one typo in longer words, none in short ones', () => {
  assert.deepEqual(ids(searchProducts(catalog, 'kemja', 'relevance')), ['kemeja', 'gamis']);
  assert.deepEqual(ids(searchProducts(catalog, 'clana', 'relevance')), ['celana']);
  assert.deepEqual(ids(searchProducts(catalog, 'cafe', 'relevance')), ['gamis']);
  assert.equal(relevance(catalog[2], 'kulit'), 1 * 4);
  assert.equal(relevance(catalog[0], 'lnn'), 0);
});

test('matches prefixes while typing', () => {
  assert.deepEqual(ids(searchProducts(catalog, 'kul', 'relevance')), ['celana']);
});

test('sorts by newest, best selling, price and rating', () => {
  assert.deepEqual(ids(searchProducts(catalog, '', 'newest')), ['kemeja', 'celana', 'gamis']);
  assert.deepEqual(ids(searchProducts(catalog, '', 'bestselling')), ['gamis', 'kemeja', 'celana']);
  assert.deepEqual(ids(searchProducts(catalog, '', 'price_asc')), ['celana', 'kemeja', 'gamis']);
  assert.deepEqual(ids(searchProducts(catalog, '', 'price_desc')), ['gamis', 'kemeja', 'celana']);
  // Same average: more ratings first.
  assert.deepEqual(ids(searchProducts(catalog, '', 'rating')), ['celana', 'gamis', 'kemeja']);
});

test('reads sort and page from the URL safely', () => {
  assert.equal(parseSearchSort(null, true), 'relevance');
  assert.equal(parseSearchSort(null, false), 'newest');
  assert.equal(parseSearchSort('relevance', false), 'newest');
  assert.equal(parseSearchSort('price_asc', true), 'price_asc');
  assert.equal(parseSearchSort('drop table', true), 'relevance');
  assert.equal(parseSearchPage('3'), 3);
  for (const bad of [null, '0', '-1', '2.5', 'x', '101']) assert.equal(parseSearchPage(bad), 1, String(bad));
});

test('builds short, shareable links', () => {
  assert.equal(searchHref('kemeja', 'relevance'), '/search?q=kemeja');
  assert.equal(searchHref('kemeja linen', 'price_asc', 2), '/search?q=kemeja+linen&sort=price_asc&page=2');
  assert.equal(searchHref('', 'newest'), '/search');
  assert.equal(searchHref('', 'bestselling'), '/search?sort=bestselling');
});

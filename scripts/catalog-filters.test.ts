import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NO_FILTERS, activeFilterCount, catalogHref, compareSizes, facetOptions, matchesFilters, parseFilters, toggleValue,
} from '../lib/product/filters';
import type { Product, ProductVariant } from '../lib/types/product';

const v = (size: string, color: string, stock = 2, reserved = 0): ProductVariant => ({ sku: `${size}-${color}`, size, color, stock, reserved });
function product(id: string, price: number, variants: ProductVariant[]): Product {
  return { id, name: id, slug: id, description: '', category: 'Kemeja', price, weight_grams: 200, variants, images: [],
    isActive: true, soldCount: 0, createdAt: 0, updatedAt: 0 };
}
const flanel = product('flanel', 149000, [v('M', 'Hitam', 0), v('L', 'Hitam'), v('M', 'Merah')]);
const batik = product('batik', 199000, [v('S', 'Navy'), v('XL', 'Coklat', 3, 3)]);
const params = (query: string) => new URLSearchParams(query);

test('parses filters from the URL and drops bad values', () => {
  assert.deepEqual(parseFilters(params('size=M,L,M&color=Hitam&min=100000&max=200000&stok=1')),
    { sizes: ['M', 'L'], colors: ['Hitam'], min: 100000, max: 200000, inStock: true, subs: [] });
  assert.deepEqual(parseFilters(params('min=-5&max=abc&stok=yes')), NO_FILTERS);
  assert.deepEqual(parseFilters(params('min=300000&max=100000')).min, 100000);
  assert.equal(parseFilters(params(`size=${'x'.repeat(41)}`)).sizes.length, 0);
  assert.equal(parseFilters(params(`size=${Array.from({ length: 30 }, (_, i) => i).join(',')}`)).sizes.length, 20);
});

test('size, colour and stock must hold for the same variant', () => {
  const black = { ...NO_FILTERS, colors: ['Hitam'] };
  assert.equal(matchesFilters(flanel, { ...black, sizes: ['M'] }), true);
  assert.equal(matchesFilters(flanel, { ...black, sizes: ['M'], inStock: true }), false);
  assert.equal(matchesFilters(flanel, { ...black, sizes: ['L'], inStock: true }), true);
  assert.equal(matchesFilters(batik, { ...NO_FILTERS, sizes: ['XL'], inStock: true }), false);
  assert.equal(matchesFilters(batik, { ...NO_FILTERS, sizes: ['S', 'XL'] }), true);
});

test('filters by price range, inclusive', () => {
  assert.equal(matchesFilters(flanel, { ...NO_FILTERS, min: 149000, max: 149000 }), true);
  assert.equal(matchesFilters(batik, { ...NO_FILTERS, max: 150000 }), false);
});

test('lists sizes in wearing order with product counts', () => {
  const facets = facetOptions([flanel, batik]);
  assert.deepEqual(facets.sizes.map((o) => o.value), ['S', 'M', 'L', 'XL']);
  assert.deepEqual(facets.sizes.find((o) => o.value === 'M'), { value: 'M', count: 1 });
  assert.deepEqual(facets.colors.map((o) => o.value), ['Coklat', 'Hitam', 'Merah', 'Navy']);
  assert.deepEqual(facets.priceRange, { low: 149000, high: 199000 });
  assert.deepEqual(['32', 'XL', 'Bebas', '29', 's'].sort(compareSizes), ['s', 'XL', '29', '32', 'Bebas']);
});

test('builds shareable links and counts active filters', () => {
  const f = { sizes: ['M', 'L'], colors: ['Hitam'], min: 100000, max: null, inStock: true, subs: [] as string[] };
  assert.equal(catalogHref('/kategori/kemeja', f, 'price_asc', 2),
    '/kategori/kemeja?size=M%2CL&color=Hitam&min=100000&stok=1&sort=price_asc&page=2');
  assert.equal(catalogHref('/kategori/kemeja', NO_FILTERS, 'newest'), '/kategori/kemeja');
  assert.equal(activeFilterCount(f), 5);
  assert.deepEqual(parseFilters(params(catalogHref('', f, 'newest').slice(1))), f);
  assert.deepEqual(toggleValue(['M'], 'M'), []);
  assert.deepEqual(toggleValue(['M'], 'L'), ['M', 'L']);
});

test('keeps the search query with filters, and relevance as its default sort', () => {
  const f = { ...NO_FILTERS, colors: ['Hitam'] };
  assert.equal(catalogHref('/search', f, 'relevance', 1, 'kemeja linen'), '/search?q=kemeja+linen&color=Hitam');
  assert.equal(catalogHref('/search', f, 'newest', 1, 'kemeja'), '/search?q=kemeja&color=Hitam&sort=newest');
  assert.equal(catalogHref('/search', NO_FILTERS, 'newest', 2), '/search?page=2');
  assert.equal(catalogHref('/search', f, 'price_asc', 1, '   '), '/search?color=Hitam&sort=price_asc');
});

test('a sub-category narrows a category and stays in the address', () => {
  const item = (subcategory?: string) => ({ price: 100000, variants: [], subcategory }) as never;
  const only = { ...NO_FILTERS, subs: ['Pashmina'] };
  assert.deepEqual([item('Pashmina'), item('Segi Empat'), item()].map((p) => matchesFilters(p, only)), [true, false, false]);
  assert.equal(catalogHref('/kategori/kerudung', only, 'newest'), '/kategori/kerudung?sub=Pashmina');
  assert.deepEqual(parseFilters(new URLSearchParams('sub=Pashmina')).subs, ['Pashmina']);
});

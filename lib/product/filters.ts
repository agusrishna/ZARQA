import { availableStock, type Product } from '@/lib/types/product';
import { parseSearchSort, type SearchSort } from '@/lib/product/search';

export interface CatalogFilters {
  sizes: string[];
  colors: string[];
  min: number | null;
  max: number | null;
  inStock: boolean;
  subs: string[];
}

export const NO_FILTERS: CatalogFilters = { sizes: [], colors: [], min: null, max: null, inStock: false, subs: [] };

const MAX_VALUES = 20;
const MAX_VALUE_LENGTH = 40;
const MAX_PRICE = 100_000_000;

type Params = { get(name: string): string | null };

function list(value: string | null) {
  if (!value) return [];
  const values = value.split(',').map((v) => v.trim()).filter((v) => v && v.length <= MAX_VALUE_LENGTH);
  return Array.from(new Set(values)).slice(0, MAX_VALUES);
}

function price(value: string | null) {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= MAX_PRICE ? n : null;
}

export function parseFilters(params: Params): CatalogFilters {
  let min = price(params.get('min'));
  let max = price(params.get('max'));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return { sizes: list(params.get('size')), colors: list(params.get('color')), min, max, inStock: params.get('stok') === '1', subs: list(params.get('sub')) };
}

export function activeFilterCount(f: CatalogFilters) {
  return f.sizes.length + f.colors.length + (f.min !== null || f.max !== null ? 1 : 0) + (f.inStock ? 1 : 0) + f.subs.length;
}

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '3XL', '4XL', 'ALL SIZE'];

// Letter sizes in wearing order, then numbers ascending, then the rest alphabetically.
export function compareSizes(a: string, b: string) {
  const rank = (s: string) => {
    const i = SIZE_ORDER.indexOf(s.toUpperCase());
    if (i >= 0) return [0, i] as const;
    const n = Number(s);
    return Number.isFinite(n) ? ([1, n] as const) : ([2, 0] as const);
  };
  const [ga, va] = rank(a);
  const [gb, vb] = rank(b);
  return ga - gb || va - vb || a.localeCompare(b, 'id');
}

export interface FacetOption {
  value: string;
  count: number;
}

// Options come from the whole category so a choice never makes others disappear.
export function facetOptions(products: Product[]) {
  const sizes = new Map<string, Set<string>>();
  const colors = new Map<string, Set<string>>();
  let low = Infinity;
  let high = 0;
  for (const product of products) {
    low = Math.min(low, product.price);
    high = Math.max(high, product.price);
    for (const variant of product.variants ?? []) {
      if (variant.size) (sizes.get(variant.size) ?? sizes.set(variant.size, new Set()).get(variant.size)!).add(product.id);
      if (variant.color) (colors.get(variant.color) ?? colors.set(variant.color, new Set()).get(variant.color)!).add(product.id);
    }
  }
  const options = (map: Map<string, Set<string>>) => [...map].map(([value, ids]) => ({ value, count: ids.size }));
  return {
    sizes: options(sizes).sort((a, b) => compareSizes(a.value, b.value)),
    colors: options(colors).sort((a, b) => a.value.localeCompare(b.value, 'id')),
    priceRange: products.length ? { low, high } : null,
  };
}

// Size, colour and stock must hold for the same variant: "M in black, in stock".
export function matchesFilters(product: Product, f: CatalogFilters) {
  if (f.subs.length && !f.subs.includes(product.subcategory ?? '')) return false;
  if (f.min !== null && product.price < f.min) return false;
  if (f.max !== null && product.price > f.max) return false;
  if (!f.sizes.length && !f.colors.length && !f.inStock) return true;
  return (product.variants ?? []).some((v) =>
    (!f.sizes.length || f.sizes.includes(v.size)) &&
    (!f.colors.length || f.colors.includes(v.color)) &&
    (!f.inStock || availableStock(v) > 0));
}

export function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}

// The search page passes its query; relevance is then the default sort, as in search.
export function catalogHref(path: string, f: CatalogFilters, sort: SearchSort, page = 1, query = '') {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (f.sizes.length) params.set('size', f.sizes.join(','));
  if (f.colors.length) params.set('color', f.colors.join(','));
  if (f.min !== null) params.set('min', String(f.min));
  if (f.max !== null) params.set('max', String(f.max));
  if (f.inStock) params.set('stok', '1');
  if (f.subs.length) params.set('sub', f.subs.join(','));
  if (sort !== parseSearchSort(null, Boolean(query.trim()))) params.set('sort', sort);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

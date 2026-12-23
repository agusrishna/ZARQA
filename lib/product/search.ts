import { toEpochSeconds } from '@/lib/firestoreTime';
import type { Product } from '@/lib/types/product';

export const SEARCH_PAGE_SIZE = 24;

export const SEARCH_SORTS = [
  { id: 'relevance', label: 'Paling sesuai' },
  { id: 'newest', label: 'Terbaru' },
  { id: 'bestselling', label: 'Terlaris' },
  { id: 'price_asc', label: 'Harga terendah' },
  { id: 'price_desc', label: 'Harga tertinggi' },
  { id: 'rating', label: 'Rating tertinggi' },
] as const;

export type SearchSort = (typeof SEARCH_SORTS)[number]['id'];

export function parseSearchSort(value: string | null, hasQuery: boolean): SearchSort {
  const known = SEARCH_SORTS.some((sort) => sort.id === value);
  if (known && (value !== 'relevance' || hasQuery)) return value as SearchSort;
  return hasQuery ? 'relevance' : 'newest';
}

export function parseSearchPage(value: string | null) {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 100 ? page : 1;
}

// Lowercase, strip accents and punctuation, collapse spaces.
export function normalize(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Optimal string alignment distance, stopping early once it exceeds max.
function withinDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2][j - 2] + 1);
      row.push(value);
      best = Math.min(best, value);
    }
    if (best > max) return false;
    rows.push(row);
  }
  return rows[a.length][b.length] <= max;
}

// One typo is allowed for words of five letters or more, two from nine.
function typoBudget(token: string) {
  return token.length >= 9 ? 2 : token.length >= 5 ? 1 : 0;
}

// How well one query word matches a field's words: 3 exact, 2 prefix, 1 typo.
function tokenScore(token: string, words: string[]) {
  let score = 0;
  for (const word of words) {
    if (word === token) return 3;
    if (word.startsWith(token)) score = Math.max(score, 2);
    else if (score < 1) {
      const budget = typoBudget(token);
      if (budget && withinDistance(token, word.slice(0, token.length + budget), budget)) score = 1;
    }
  }
  return score;
}

const FIELD_WEIGHTS = { name: 4, category: 3, variant: 2, description: 1 } as const;

function fields(product: Product) {
  const variants = product.variants ?? [];
  return {
    name: normalize(product.name ?? '').split(' '),
    category: normalize(`${product.category ?? ''} ${product.subcategory ?? ''}`).split(' '),
    variant: normalize(variants.map((v) => `${v.color} ${v.size}`).join(' ')).split(' '),
    description: normalize(product.description ?? '').split(' '),
  };
}

// Every query word must match some field. Returns 0 when the product does not match.
export function relevance(product: Product, query: string) {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return 0;
  const words = fields(product);
  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS) as Array<[keyof typeof FIELD_WEIGHTS, number]>) {
      best = Math.max(best, tokenScore(token, words[field]) * weight);
    }
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

const created = (product: Product) => toEpochSeconds(product.createdAt) ?? 0;

const COMPARE: Record<Exclude<SearchSort, 'relevance'>, (a: Product, b: Product) => number> = {
  newest: (a, b) => created(b) - created(a),
  bestselling: (a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0),
  price_asc: (a, b) => a.price - b.price,
  price_desc: (a, b) => b.price - a.price,
  rating: (a, b) => (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0),
};

export function searchProducts(products: Product[], query: string, sort: SearchSort) {
  const hasQuery = normalize(query).length > 0;
  const scored = products
    .map((product) => ({ product, score: hasQuery ? relevance(product, query) : 1 }))
    .filter((entry) => entry.score > 0);
  scored.sort((a, b) => {
    const primary = sort === 'relevance' ? b.score - a.score : COMPARE[sort](a.product, b.product);
    // Stable, useful tie-breaks: best sellers, then name.
    return primary || (b.product.soldCount ?? 0) - (a.product.soldCount ?? 0) || a.product.name.localeCompare(b.product.name, 'id');
  });
  return scored.map((entry) => entry.product);
}

export function searchHref(query: string, sort: SearchSort, page = 1) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (sort !== parseSearchSort(null, Boolean(query.trim()))) params.set('sort', sort);
  if (page > 1) params.set('page', String(page));
  const search = params.toString();
  return search ? `/search?${search}` : '/search';
}

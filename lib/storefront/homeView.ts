import { liveFlash } from '@/lib/product/flashSale';
import { slugify } from '@/lib/slug';
import type { Product } from '@/lib/types/product';

export interface HomeSlide { id: string; eyebrow: string; title: string; body: string; cta: string; href: string; image?: string }

export interface HomeCategory { name: string; href: string; image?: string }

/** Categories in name order, each with the picture of its best seller. */
export function homeCategories(products: Product[]): HomeCategory[] {
  const best = new Map<string, Product>();
  for (const product of products) {
    if (!product.category) continue;
    const current = best.get(product.category);
    if (!current || (!current.images[0] && product.images[0]) || (product.images[0] && product.soldCount > current.soldCount)) best.set(product.category, product);
  }
  return [...best].sort(([a], [b]) => a.localeCompare(b, 'id'))
    .map(([name, product]) => ({ name, href: `/kategori/${slugify(name)}`, image: product.images[0] }));
}

export interface FlashItem { product: Product; price: number; endsAtMs: number; sold: number; quota: number }

/** Running flash sales, soonest end first. */
export function flashItems(products: Product[], nowMs: number): FlashItem[] {
  return products.flatMap((product) => {
    const flash = liveFlash(product, nowMs);
    return flash && product.flashSale ? [{ product, price: flash.price, endsAtMs: flash.endsAtMs, sold: product.flashSale.sold, quota: product.flashSale.quota }] : [];
  }).sort((a, b) => a.endsAtMs - b.endsAtMs);
}

export const FEED_TABS = [
  { id: 'rekomendasi', label: 'Rekomendasi' }, { id: 'terlaris', label: 'Terlaris' }, { id: 'terbaru', label: 'Terbaru' },
] as const;
export type FeedTab = (typeof FEED_TABS)[number]['id'];

const inStock = (product: Product) => product.variants.some((v) => v.stock - v.reserved > 0);

/** Products for a feed tab; sold-out products go last in every tab. */
export function feedProducts(products: Product[], tab: FeedTab): Product[] {
  const score = (p: Product) => (tab === 'terbaru' ? p.createdAt : tab === 'terlaris' ? p.soldCount : p.soldCount * (1 + (p.ratingAvg ?? 0) / 5));
  return [...products].sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || score(b) - score(a) || b.createdAt - a.createdAt);
}

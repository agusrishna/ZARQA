import { priceTag } from '@/lib/product/flashSale';
import type { Product } from '@/lib/types/product';

export interface DealItem {
  product: Product;
  price: number;
  strike?: number;
  discountPct: number | null;
  flashEndsAtMs?: number;
}

export function dealItem(product: Product, nowMs: number): DealItem {
  const tag = priceTag(product, nowMs);
  return { product, price: tag.price, strike: tag.strike, discountPct: tag.discountPct, flashEndsAtMs: tag.flash?.endsAtMs };
}

/** The top block: live flash sales first (with the soonest end for the countdown), else the deepest discounts. */
export function hematBlock(items: DealItem[]) {
  const flash = items.filter(item => item.flashEndsAtMs !== undefined)
    .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0));
  if (flash.length) {
    return { kind: 'flash' as const, endsAtMs: Math.min(...flash.map(item => item.flashEndsAtMs!)), items: flash.slice(0, 6) };
  }
  const discounted = items.filter(item => item.discountPct).sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0));
  return { kind: 'discount' as const, endsAtMs: null, items: discounted.slice(0, 6) };
}

export const DEAL_TABS = [
  { id: 'rekomendasi', label: 'Rekomendasi' },
  { id: 'diskon', label: 'Diskon Terbesar' },
  { id: 'harga', label: 'Harga Terbaik' },
] as const;

/** Rows for a tab: a fixed tab id, or "cat:<category>". */
export function tabItems(items: DealItem[], tab: string): DealItem[] {
  if (tab === 'diskon') return items.filter(item => item.discountPct).sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0));
  if (tab === 'harga') return [...items].sort((a, b) => a.price - b.price);
  if (tab.startsWith('cat:')) {
    const category = tab.slice(4);
    return items.filter(item => item.product.category === category).sort(byPopularity);
  }
  return [...items].sort(byPopularity);
}

function byPopularity(a: DealItem, b: DealItem) {
  const score = (item: DealItem) => (item.product.soldCount ?? 0) * (1 + (item.product.ratingAvg ?? 0) / 5) + (item.discountPct ?? 0);
  return score(b) - score(a);
}

/** "1,2RB+", like Shopee's sold counter. */
export function soldLabel(count: number): string {
  if (count >= 1000) return `${(Math.floor(count / 100) / 10).toLocaleString('id-ID')}RB+`;
  return String(count);
}

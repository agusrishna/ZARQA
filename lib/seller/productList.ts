import { availableStock, type Product } from '@/lib/types/product';
import { preorderDays } from '@/lib/product/preorder';
import { toMs } from '@/lib/product/flashSale';
import { listingGaps, stockOf } from '@/lib/seller/productDraft';

export type ProductTab = 'live' | 'sold_out' | 'inactive';
export const PRODUCT_TABS: { id: ProductTab; label: string }[] = [
  { id: 'live', label: 'Tampil' }, { id: 'sold_out', label: 'Habis' }, { id: 'inactive', label: 'Diarsipkan' },
];
export type ProductChip = 'scheduled' | 'low' | 'preorder' | 'flash' | 'discount' | 'gaps';
export const PRODUCT_CHIPS: { id: ProductChip; label: string }[] = [
  { id: 'low', label: 'Stok menipis' }, { id: 'preorder', label: 'Pre-Order' }, { id: 'flash', label: 'Flash sale' }, { id: 'discount', label: 'Harga coret' }, { id: 'gaps', label: 'Perlu dilengkapi' },
  { id: 'scheduled', label: 'Terjadwal' },
];
export const PRODUCT_SORTS = [
  { id: 'newest', label: 'Terbaru' }, { id: 'best', label: 'Penjualan terbanyak' }, { id: 'stock', label: 'Stok paling sedikit' },
  { id: 'price_low', label: 'Harga terendah' }, { id: 'price_high', label: 'Harga tertinggi' },
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number]['id'];

export const tabOf = (product: Product): ProductTab => (!product.isActive ? 'inactive' : stockOf(product) > 0 ? 'live' : 'sold_out');

export function flashState(product: Product, nowMs: number): 'live' | 'scheduled' | null {
  const flash = product.flashSale;
  const ends = toMs(flash?.endsAt as number | undefined);
  if (!flash || ends === undefined || ends <= nowMs || flash.sold >= flash.quota) return null;
  return (toMs(flash.startsAt as number) ?? 0) <= nowMs ? 'live' : 'scheduled';
}

export const lowVariants = (product: Product, threshold: number) =>
  product.variants.filter((variant) => availableStock(variant) > 0 && availableStock(variant) <= threshold).length;

function hasChip(product: Product, chip: ProductChip, threshold: number, nowMs: number) {
  switch (chip) {
    case 'scheduled': return !product.isActive && Boolean(product.publishAt);
    case 'low': return lowVariants(product, threshold) > 0;
    case 'preorder': return preorderDays(product) > 0;
    case 'flash': return flashState(product, nowMs) !== null;
    case 'discount': return (product.compareAtPrice ?? 0) > product.price;
    case 'gaps': return listingGaps(product).length > 0;
  }
}

export interface ProductQuery { tab: ProductTab; chip: ProductChip | null; sort: ProductSort; category: string; search: string }

export function selectProducts(products: Product[], query: ProductQuery, threshold: number, nowMs: number): Product[] {
  const words = query.search.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = products.filter((product) => tabOf(product) === query.tab
    && (!query.chip || hasChip(product, query.chip, threshold, nowMs))
    && (!query.category || product.category === query.category)
    && words.every((word) => product.name.toLowerCase().includes(word) || product.variants.some((variant) => variant.sku.toLowerCase().includes(word))));
  // Products arrive newest first, and sort keeps that order among equals.
  switch (query.sort) {
    case 'best': return rows.sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0));
    case 'stock': return rows.sort((a, b) => stockOf(a) - stockOf(b));
    case 'price_low': return rows.sort((a, b) => a.price - b.price);
    case 'price_high': return rows.sort((a, b) => b.price - a.price);
    default: return rows;
  }
}

export interface ProductHint { text: string; action: string; href: string }

/** One useful next step per product, from its own data. */
export function productHint(product: Product, bestIds: string[], threshold: number, canFlash: boolean): ProductHint | null {
  const edit = `/seller/products/${encodeURIComponent(product.id)}/edit`;
  if (stockOf(product) === 0) return { text: 'Stok habis', action: 'Isi stok', href: `${edit}?bagian=variasi` };
  const low = lowVariants(product, threshold);
  if (low) return { text: `${low} variasi hampir habis`, action: 'Atur stok', href: `${edit}?bagian=variasi` };
  const gaps = listingGaps(product);
  if (gaps.length) return { text: gaps[0], action: 'Lengkapi', href: edit };
  if (canFlash && bestIds.includes(product.id)) return { text: 'Paling laku di toko', action: 'Buat flash sale', href: `${edit}?bagian=flash` };
  return null;
}

export const bestSellers = (products: Product[]) =>
  products.filter((product) => product.isActive && product.soldCount > 0).sort((a, b) => b.soldCount - a.soldCount).slice(0, 3).map((product) => product.id);

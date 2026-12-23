import { availableStock, type ParcelSize, type Product, type ProductVariant } from '@/lib/types/product';
import { cleanAttributes } from '@/lib/product/attributes';
import { preorderDays } from '@/lib/product/preorder';
import { variantPrice } from '@/lib/product/variantPrice';
import { toMs } from '@/lib/product/flashSale';

/** The product form's working copy. Every variant carries its own full price here. */
export interface DraftVariant extends ProductVariant { price: number; isNew?: boolean }

export interface ProductDraft {
  name: string; description: string; category: string; subcategory: string; used: boolean;
  images: string[]; videoUrl: string;
  attributes: Record<string, string>;
  sizeGuide: string; sizeChartUrl: string;
  colorImages: Record<string, string>;
  variants: DraftVariant[];
  weight: number;
  /** All three are NaN while the size is not filled in. */
  size: ParcelSize;
  /** Epoch ms when the hidden product goes live; 0 without a schedule. */
  publishAt: number;
  compareAtPrice: number; minPerOrder: number; maxPerOrder: number; maxPerBuyer: number; baseHpp: number;
  /** 0 while pre-order is off. */
  preorderDays: number;
}

export const MAX_PHOTOS = 9;
export const NAME_MAX = 255;
export const DESCRIPTION_MAX = 3000;
export const VIDEO_MAX_BYTES = 10 * 1024 * 1024; // Same limit as storage.rules.

export function draftFrom(product?: Product & { base_hpp?: number }): ProductDraft {
  return {
    name: product?.name ?? '', description: product?.description ?? '', category: product?.category ?? '',
    subcategory: product?.subcategory ?? '', used: product?.condition === 'used',
    images: product?.images ?? [], videoUrl: product?.videoUrl ?? '',
    attributes: cleanAttributes(product?.attributes),
    sizeGuide: product?.sizeGuide ?? '', sizeChartUrl: product?.sizeChartUrl ?? '',
    colorImages: product?.colorImages ?? {},
    variants: (product?.variants ?? []).map((variant) => ({ ...variant, price: variantPrice(product!, variant) })),
    weight: product?.weight_grams ?? NaN,
    size: product?.dimensions_cm ?? { length: NaN, width: NaN, height: NaN },
    publishAt: (!product?.isActive && toMs(product?.publishAt)) || 0,
    compareAtPrice: product?.compareAtPrice ?? 0, minPerOrder: product?.minPerOrder ?? 1, maxPerOrder: product?.maxPerOrder ?? 0, maxPerBuyer: product?.maxPerBuyer ?? 0,
    baseHpp: product?.base_hpp ?? 0, preorderDays: preorderDays(product),
  };
}

export const PARCEL_MAX_CM = 200;

/** The size to store, null when empty, or 'invalid' when only part of it is usable. */
export function parcelSize(size: ParcelSize): ParcelSize | null | 'invalid' {
  const sides = [size.length, size.width, size.height];
  if (sides.every((side) => Number.isNaN(side))) return null;
  return sides.every((side) => Number.isSafeInteger(side) && side >= 1 && side <= PARCEL_MAX_CM) ? size : 'invalid';
}

/** The product price is the lowest one; only dearer variants store their own. */
export function splitPrices(variants: DraftVariant[]): { price: number; variants: ProductVariant[] } {
  const price = variants.length ? Math.min(...variants.map((variant) => variant.price)) : NaN;
  return {
    price,
    variants: variants.map((draft) => {
      const variant: ProductVariant & { isNew?: boolean } = { ...draft };
      delete variant.isNew;
      // A copied variant starts in the main warehouse; a saved one keeps its own split.
      delete variant.at;
      delete variant.held;
      if (draft.price === price) delete variant.price;
      return variant;
    }),
  };
}

export const colorsOf = (variants: ProductVariant[]) => [...new Set(variants.map((variant) => variant.color))];
export const sizesOf = (variants: ProductVariant[]) => [...new Set(variants.map((variant) => variant.size))];

const code = (text: string) => text.toUpperCase().normalize('NFKD').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');

export function suggestSku(name: string, color: string, size: string, taken: Set<string>) {
  const base = [code(name).split('-').filter((part) => part !== 'ZARQA').slice(0, 2).join('-') || 'PRODUK', code(color), code(size)].filter(Boolean).join('-').slice(0, 50);
  let sku = base;
  for (let n = 2; taken.has(sku); n++) sku = `${base}-${n}`;
  return sku;
}

/** Adds the missing colour and size pairs, priced like the closest variant. */
export function addCombinations(draft: Pick<ProductDraft, 'name' | 'variants'>, colors: string[], sizes: string[]): DraftVariant[] {
  const next = [...draft.variants];
  const taken = new Set(next.map((variant) => variant.sku));
  for (const color of colors) for (const size of sizes) {
    if (next.some((variant) => variant.color === color && variant.size === size)) continue;
    const like = next.find((variant) => variant.size === size) ?? next.find((variant) => variant.color === color);
    const sku = suggestSku(draft.name, color, size, taken);
    taken.add(sku);
    next.push({ sku, color, size, stock: 0, reserved: 0, price: like?.price ?? NaN, isNew: true, ...(like?.weight_grams ? { weight_grams: like.weight_grams } : {}) });
  }
  return next;
}

export function movePhoto(images: string[], from: number, to: number) {
  if (to < 0 || to >= images.length) return images;
  const next = [...images];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

type Listing = Pick<Product, 'images' | 'description' | 'sizeGuide' | 'sizeChartUrl' | 'attributes'>;

/** What still makes the listing weaker for buyers. Never blocks saving. */
export function listingGaps(product: Listing): string[] {
  return [
    ...((product.images ?? []).length < 3 ? ['Tambah foto, paling sedikit 3'] : []),
    ...((product.description ?? '').trim().length < 100 ? ['Lengkapi deskripsi, paling sedikit 100 karakter'] : []),
    ...(!product.sizeGuide?.trim() && !product.sizeChartUrl ? ['Isi tabel ukuran'] : []),
    ...(!cleanAttributes(product.attributes).material ? ['Isi atribut bahan'] : []),
  ];
}

export const stockOf = (product: Pick<Product, 'variants'>) => (product.variants ?? []).reduce((sum, variant) => sum + Math.max(0, availableStock(variant)), 0);
export const reservedOf = (product: Pick<Product, 'variants'>) => (product.variants ?? []).reduce((sum, variant) => sum + variant.reserved, 0);

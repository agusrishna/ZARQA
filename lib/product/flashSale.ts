import type { FlashSale, Product, ProductVariant } from '@/lib/types/product';
import { variantPrice } from '@/lib/product/variantPrice';

// Mirrors functions/services/flash_sale.py: the server decides the price at
// checkout; this only shows it.
export const FLASH_MAX_DAYS = 7;
export const FLASH_MAX_QUOTA = 10000;

type TimeLike = number | { toMillis(): number } | { seconds: number } | undefined | null;

export function toMs(value: TimeLike): number | undefined {
  if (typeof value === 'number') return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') return (value as { toMillis(): number }).toMillis();
  if (value && typeof (value as { seconds?: unknown }).seconds === 'number') return (value as { seconds: number }).seconds * 1000;
  return undefined;
}

export interface LiveFlash {
  price: number;
  endsAtMs: number;
  remaining: number;
}

type Priced = Pick<Product, 'price' | 'compareAtPrice' | 'flashSale' | 'promo'> & { variants?: ProductVariant[] };
type Variant = Partial<Pick<ProductVariant, 'sku' | 'price'>> | null | undefined;

const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : 0);

function running(window: { startsAt: unknown; endsAt: unknown }, nowMs: number): number | null {
  const starts = toMs(window.startsAt as TimeLike);
  const ends = toMs(window.endsAt as TimeLike);
  return starts !== undefined && ends !== undefined && starts <= nowMs && nowMs < ends ? ends : null;
}

/** The live flash sale of one variant, or of the whole product when no variant is given. */
export function liveFlash(product: Priced, nowMs: number, variant?: Variant): LiveFlash | null {
  const flash = product.flashSale;
  const endsAtMs = flash ? running(flash, nowMs) : null;
  if (!flash || endsAtMs === null) return null;
  if (flash.variantPrices) {
    const offers = (variant ? [variant] : product.variants ?? []).flatMap((v) => {
      const price = flash.variantPrices![v.sku ?? ''];
      const remaining = count(flash.variantQuotas?.[v.sku ?? '']) - count(flash.variantSold?.[v.sku ?? '']);
      return Number.isSafeInteger(price) && price > 0 && price < variantPrice(product, v) && remaining > 0 ? [{ price, remaining }] : [];
    });
    return offers.length ? { price: Math.min(...offers.map((o) => o.price)), endsAtMs, remaining: offers.reduce((sum, o) => sum + o.remaining, 0) } : null;
  }
  const { price, quota, sold } = flash;
  if (!Number.isSafeInteger(price) || price <= 0 || price >= product.price) return null;
  if (!Number.isSafeInteger(quota) || !Number.isSafeInteger(sold) || sold >= quota) return null;
  return { price, endsAtMs, remaining: quota - sold };
}

/** The live shop discount on one variant. */
export function livePromo(product: Priced, nowMs: number, variant: Variant): { price: number; endsAtMs: number } | null {
  const endsAtMs = product.promo ? running(product.promo, nowMs) : null;
  const price = product.promo?.prices?.[variant?.sku ?? ''];
  return endsAtMs !== null && Number.isSafeInteger(price) && price! > 0 && price! < variantPrice(product, variant)
    ? { price: price!, endsAtMs } : null;
}

/** The price without a flash sale: the shop discount, else the variant's own price. */
export function basePrice(product: Priced, nowMs: number, variant?: Variant): number {
  return livePromo(product, nowMs, variant)?.price ?? variantPrice(product, variant);
}

/** What one unit of this variant costs now. A flash price wins over a shop discount. */
export function effectivePrice(product: Priced, nowMs: number, variant?: Variant): number {
  return liveFlash(product, nowMs, variant)?.price ?? basePrice(product, nowMs, variant);
}

/** Lowest and highest price a buyer pays now across the variants. */
export function payRange(product: Priced, nowMs: number): { min: number; max: number } {
  const prices = (product.variants ?? []).map((variant) => effectivePrice(product, nowMs, variant));
  if (!prices.length) prices.push(effectivePrice(product, nowMs));
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

// What a price tag shows: the price paid now and the price struck through.
// Without a variant it is the cheapest variant's tag.
export function priceTag(product: Priced, nowMs: number, variant?: Variant) {
  const shown = variant ?? (product.variants ?? []).reduce<ProductVariant | null>((best, v) =>
    (!best || effectivePrice(product, nowMs, v) < effectivePrice(product, nowMs, best) ? v : best), null);
  const flash = liveFlash(product, nowMs, shown);
  const regular = variantPrice(product, shown);
  const price = effectivePrice(product, nowMs, shown);
  const reference = price < regular ? Math.max(regular, product.compareAtPrice ?? 0) : product.compareAtPrice;
  const strike = reference && reference > price ? reference : undefined;
  return { price, strike, discountPct: strike ? Math.round(((strike - price) / strike) * 100) : null, flash };
}

export function formatWibTime(ms: number) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    .format(new Date(ms)) + ' WIB';
}

export type { FlashSale };

import type { FlashSale, Product } from '@/lib/types/product';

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

export function liveFlash(product: Pick<Product, 'price' | 'flashSale'>, nowMs: number): LiveFlash | null {
  const flash = product.flashSale;
  if (!flash) return null;
  const starts = toMs(flash.startsAt as TimeLike);
  const ends = toMs(flash.endsAt as TimeLike);
  const { price, quota, sold } = flash;
  if (starts === undefined || ends === undefined || !(starts <= nowMs && nowMs < ends)) return null;
  if (!Number.isSafeInteger(price) || price <= 0 || price >= product.price) return null;
  if (!Number.isSafeInteger(quota) || !Number.isSafeInteger(sold) || sold >= quota) return null;
  return { price, endsAtMs: ends, remaining: quota - sold };
}

export function effectivePrice(product: Pick<Product, 'price' | 'flashSale'>, nowMs: number): number {
  return liveFlash(product, nowMs)?.price ?? product.price;
}

// What a price tag shows: the price paid now and the price struck through.
export function priceTag(product: Pick<Product, 'price' | 'compareAtPrice' | 'flashSale'>, nowMs: number) {
  const flash = liveFlash(product, nowMs);
  const price = flash?.price ?? product.price;
  const reference = flash ? Math.max(product.price, product.compareAtPrice ?? 0) : product.compareAtPrice;
  const strike = reference && reference > price ? reference : undefined;
  return { price, strike, discountPct: strike ? Math.round(((strike - price) / strike) * 100) : null, flash };
}

export function formatWibTime(ms: number) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    .format(new Date(ms)) + ' WIB';
}

export interface FlashDraft {
  price: number;
  startsAtMs: number;
  endsAtMs: number;
  quota: number;
}

export function validateFlashDraft(d: FlashDraft, regularPrice: number): string | null {
  if (!Number.isSafeInteger(d.price) || d.price <= 0 || d.price >= regularPrice) return 'Harga flash sale harus di bawah harga jual.';
  if (!Number.isFinite(d.startsAtMs) || !Number.isFinite(d.endsAtMs) || d.endsAtMs <= d.startsAtMs) return 'Waktu selesai harus setelah waktu mulai.';
  if (d.endsAtMs - d.startsAtMs > FLASH_MAX_DAYS * 24 * 60 * 60 * 1000) return `Flash sale paling lama ${FLASH_MAX_DAYS} hari.`;
  if (!Number.isSafeInteger(d.quota) || d.quota < 1 || d.quota > FLASH_MAX_QUOTA) return `Kuota antara 1 dan ${FLASH_MAX_QUOTA}.`;
  return null;
}

export type { FlashSale };

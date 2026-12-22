// Flash sales and shop discounts, set per variant. Pure, so tests run anywhere;
// the server checks every price again at checkout.
import { toMs } from '@/lib/product/flashSale';
import { variantPrice } from '@/lib/product/variantPrice';
import { availableStock, type Product } from '@/lib/types/product';

export type PromoKind = 'flash' | 'discount';
export const PROMO_LIMITS = {
  flash: { days: 7, products: 20, label: 'Flash sale' },
  discount: { days: 180, products: 50, label: 'Diskon' },
} as const;
export const PROMO_NAME_MAX = 60;
export const PROMO_QUOTA_MAX = 10000;

/** One variant in the promo form. price and quota are NaN while empty. */
export interface PromoRow { sku: string; label: string; regular: number; stock: number; sold: number; on: boolean; price: number; quota: number }
export type PromoRows = Record<string, PromoRow[]>;

export const variantLabel = (v: { color: string; size: string }) => [v.color, v.size].filter(Boolean).join(', ');

export const promoOf = (product: Product, kind: PromoKind) => (kind === 'flash' ? product.flashSale : product.promo);

/** Form rows of a product, filled from its current promo when `current` is set. */
export function promoRows(product: Product, kind: PromoKind, current = false): PromoRow[] {
  const flash = current ? product.flashSale : undefined;
  const promo = current ? product.promo : undefined;
  return product.variants.map((variant) => {
    const stock = Math.max(0, availableStock(variant));
    const base = { sku: variant.sku, label: variantLabel(variant), regular: variantPrice(product, variant), stock, sold: 0, on: true, price: NaN, quota: kind === 'flash' ? stock || NaN : NaN };
    if (kind === 'discount') return promo ? { ...base, on: variant.sku in promo.prices, price: promo.prices[variant.sku] ?? NaN } : base;
    if (!flash) return base;
    // An older sale has one price and one shared quota; it starts again per variant.
    if (!flash.variantPrices) return { ...base, price: flash.price, quota: Math.min(stock, Math.max(0, flash.quota - flash.sold)) || NaN };
    return {
      ...base, on: variant.sku in flash.variantPrices, price: flash.variantPrices[variant.sku] ?? NaN,
      quota: flash.variantQuotas?.[variant.sku] ?? base.quota, sold: flash.variantSold?.[variant.sku] ?? 0,
    };
  });
}

/** Fills price and quota of every variant that takes part. Prices round down to a full hundred. */
export function fillRows(rows: PromoRow[], percent: number, quota: number): PromoRow[] {
  return rows.map((row) => (!row.on ? row : {
    ...row,
    ...(percent > 0 && percent < 100 ? { price: Math.max(100, Math.floor((row.regular * (100 - percent)) / 100 / 100) * 100) } : {}),
    ...(quota > 0 ? { quota } : {}),
  }));
}

export interface PromoWindow { name: string; startsAtMs: number; endsAtMs: number }

export function checkPromo(kind: PromoKind, form: PromoWindow, rows: PromoRows, names: Record<string, string>): string | null {
  const limit = PROMO_LIMITS[kind];
  if (kind === 'discount' && (!form.name.trim() || form.name.trim().length > PROMO_NAME_MAX)) return `Isi nama diskon, paling panjang ${PROMO_NAME_MAX} karakter.`;
  if (!Number.isFinite(form.startsAtMs) || !Number.isFinite(form.endsAtMs) || form.endsAtMs <= form.startsAtMs) return 'Waktu selesai harus setelah waktu mulai.';
  if (form.endsAtMs - form.startsAtMs > limit.days * 86_400_000) return `${limit.label} paling lama ${limit.days} hari.`;
  const ids = Object.keys(rows);
  if (!ids.length) return 'Pilih paling sedikit satu produk.';
  if (ids.length > limit.products) return `${limit.label} memuat paling banyak ${limit.products} produk.`;
  for (const id of ids) {
    const on = rows[id].filter((row) => row.on);
    if (!on.length) return `Nyalakan paling sedikit satu varian ${names[id]}, atau keluarkan produknya.`;
    for (const row of on) {
      const where = `${names[id]} (${row.label})`;
      if (!Number.isSafeInteger(row.price) || row.price <= 0 || row.price >= row.regular) return `Harga promo ${where} harus di bawah harga normalnya.`;
      if (kind === 'flash') {
        if (!Number.isSafeInteger(row.quota) || row.quota < 1 || row.quota > PROMO_QUOTA_MAX) return `Isi kuota ${where}, antara 1 dan ${PROMO_QUOTA_MAX.toLocaleString('id-ID')}.`;
        if (row.quota < row.sold) return `Kuota ${where} tidak boleh di bawah ${row.sold} yang sudah terpakai.`;
      }
    }
  }
  return null;
}

/** The stored price and quota maps. Counters come from the live document, never from the form. */
export function promoMaps(rows: PromoRow[]) {
  const on = rows.filter((row) => row.on);
  const prices = Object.fromEntries(on.map((row) => [row.sku, row.price]));
  const quotas = Object.fromEntries(on.map((row) => [row.sku, row.quota]));
  return { prices, quotas, lowest: Math.min(...Object.values(prices)), total: on.reduce((sum, row) => sum + row.quota, 0) };
}

export type PromoState = 'live' | 'scheduled' | 'ended';
export interface PromoGroup { id: string; name: string; startsAtMs: number; endsAtMs: number; state: PromoState; products: Product[] }

/** Products that share one promo, running first, then scheduled, then ended. */
export function promoGroups(products: Product[], kind: PromoKind, nowMs: number): PromoGroup[] {
  const groups = new Map<string, PromoGroup>();
  for (const product of products) {
    const promo = promoOf(product, kind);
    const startsAtMs = toMs(promo?.startsAt as number);
    const endsAtMs = toMs(promo?.endsAt as number);
    if (!promo || startsAtMs === undefined || endsAtMs === undefined) continue;
    const found = groups.get(promo.id);
    if (found) found.products.push(product);
    else {
      groups.set(promo.id, {
        id: promo.id, name: 'name' in promo && promo.name ? promo.name : PROMO_LIMITS[kind].label, startsAtMs, endsAtMs,
        state: nowMs >= endsAtMs ? 'ended' : nowMs >= startsAtMs ? 'live' : 'scheduled', products: [product],
      });
    }
  }
  const rank = { live: 0, scheduled: 1, ended: 2 };
  return [...groups.values()].sort((a, b) => rank[a.state] - rank[b.state] || (a.state === 'ended' ? b.endsAtMs - a.endsAtMs : a.startsAtMs - b.startsAtMs));
}

/** True while another promo of this kind still holds the product. */
export function promoTaken(product: Product, kind: PromoKind, ownId: string | null, nowMs: number): boolean {
  const promo = promoOf(product, kind);
  return !!promo && promo.id !== ownId && (toMs(promo.endsAt as number) ?? 0) > nowMs;
}

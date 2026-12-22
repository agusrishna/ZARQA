// Mirrors functions/services/bundles.py; the server decides the saving.
export const BUNDLE_MIN_PRODUCTS = 2;
export const BUNDLE_MAX_PRODUCTS = 4;
export const BUNDLE_MAX_ACTIVE = 50;

export const ADDON_MAX_PRODUCTS = 10;
export const ADDON_MAX_UNITS = 20;

export interface SetBundle {
  id: string;
  title: string;
  kind?: undefined;
  productIds: string[];
  discountPerSet: number;
  // Variants that count, per product; a product without an entry counts with all of them.
  skus?: Record<string, string[]>;
}

// productIds[0] is the main product; each unit of it unlocks add-ons at their own prices.
export interface AddonDeal {
  id: string;
  title: string;
  kind: 'addon';
  productIds: string[];
  addonPrices: Record<string, Record<string, number>>;
  maxAddons: number;
}

export type Bundle = SetBundle | AddonDeal;
export interface BundleLine { productId: string; sku: string; quantity: number; price: number; flashApplied?: boolean }

const isMap = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const rupiah = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

export function validBundle(id: string, data: Record<string, unknown> | undefined): Bundle | null {
  if (!data || data.isActive !== true) return null;
  const addon = data.kind === 'addon';
  const ids = data.productIds;
  if (!Array.isArray(ids) || ids.length < BUNDLE_MIN_PRODUCTS || ids.length > (addon ? ADDON_MAX_PRODUCTS + 1 : BUNDLE_MAX_PRODUCTS)) return null;
  if (new Set(ids).size !== ids.length || !ids.every((x) => typeof x === 'string' && x)) return null;
  const base = { id, title: String(data.title ?? ''), productIds: ids as string[] };
  if (addon) {
    const prices = data.addonPrices;
    if (!isMap(prices) || !rupiah(data.maxAddons) || data.maxAddons > ADDON_MAX_UNITS) return null;
    const clean = Object.fromEntries(base.productIds.slice(1).filter((pid) => isMap(prices[pid]))
      .map((pid) => [pid, Object.fromEntries(Object.entries(prices[pid] as Record<string, unknown>).filter((entry): entry is [string, number] => rupiah(entry[1])))]));
    return Object.keys(clean).length ? { ...base, kind: 'addon', addonPrices: clean, maxAddons: data.maxAddons } : null;
  }
  if (!rupiah(data.discountPerSet)) return null;
  if (data.skus !== undefined && !(isMap(data.skus) && Object.values(data.skus).every(Array.isArray))) return null;
  return { ...base, discountPerSet: data.discountPerSet, ...(data.skus ? { skus: data.skus as Record<string, string[]> } : {}) };
}

export interface AppliedBundle { id: string; title: string; sets: number; saving: number }

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function bundleSavings(bundles: Bundle[], lines: BundleLine[]) {
  const units = new Map<string, { productId: string; sku: string; left: number; price: number }>();
  for (const line of lines) {
    const key = JSON.stringify([line.productId, line.sku]);
    const unit = units.get(key);
    if (unit) unit.left += line.quantity;
    else units.set(key, { productId: line.productId, sku: line.sku, left: line.quantity, price: line.price });
  }
  const all = [...units.values()].sort((a, b) => order(a.productId, b.productId) || order(a.sku, b.sku));
  const pool = (bundle: Bundle, pid: string) => {
    const only = bundle.kind === 'addon' ? undefined : bundle.skus?.[pid];
    return all.filter((unit) => unit.productId === pid && (!only || only.includes(unit.sku)));
  };
  const left = (list: typeof all) => list.reduce((sum, unit) => sum + unit.left, 0);
  const take = (list: typeof all, amount: number) => {
    for (const unit of list) {
      const used = Math.min(amount, unit.left);
      unit.left -= used;
      amount -= used;
    }
  };

  const applied: AppliedBundle[] = [];
  let total = 0;
  const sets = bundles.filter((b): b is SetBundle => b.kind !== 'addon').sort((a, b) => b.discountPerSet - a.discountPerSet || order(a.id, b.id));
  for (const bundle of sets) {
    const pools = bundle.productIds.map((pid) => pool(bundle, pid));
    const complete = Math.min(...pools.map(left));
    if (complete <= 0) continue;
    pools.forEach((list) => take(list, complete));
    const saving = complete * bundle.discountPerSet;
    total += saving;
    applied.push({ id: bundle.id, title: bundle.title, sets: complete, saving });
  }
  for (const deal of bundles.filter((b): b is AddonDeal => b.kind === 'addon').sort((a, b) => order(a.id, b.id))) {
    const mains = pool(deal, deal.productIds[0]);
    const room = left(mains) * deal.maxAddons;
    const offers = all.flatMap((unit) => {
      const price = deal.addonPrices[unit.productId]?.[unit.sku];
      return price !== undefined && unit.price > price ? [{ unit, each: unit.price - price }] : [];
    }).sort((a, b) => b.each - a.each);
    let taken = 0;
    let saving = 0;
    for (const { unit, each } of offers) {
      const used = Math.min(unit.left, room - taken);
      if (used <= 0) continue;
      unit.left -= used;
      taken += used;
      saving += used * each;
    }
    if (!taken) continue;
    take(mains, Math.ceil(taken / deal.maxAddons));
    total += saving;
    applied.push({ id: deal.id, title: deal.title, sets: taken, saving });
  }
  return { total, applied };
}

export const FLASH_NOT_IN_BUNDLES = 'Barang flash sale tidak dihitung untuk paket hemat.';

// Same as bundle_lines on the server: flash sale units are already discounted.
export function bundleLinesOf<T extends BundleLine>(lines: T[]): T[] {
  return lines.filter((line) => !line.flashApplied);
}

export function validateBundleDraft(d: { title: string; productIds: string[]; discountPerSet: number }, prices: Record<string, number>) {
  if (!d.title.trim() || d.title.trim().length > 60) return 'Isi nama paket (maksimal 60 karakter).';
  if (d.productIds.length < BUNDLE_MIN_PRODUCTS || d.productIds.length > BUNDLE_MAX_PRODUCTS) return `Pilih ${BUNDLE_MIN_PRODUCTS} sampai ${BUNDLE_MAX_PRODUCTS} produk.`;
  if (new Set(d.productIds).size !== d.productIds.length) return 'Produk dalam paket tidak boleh sama.';
  if (!Number.isSafeInteger(d.discountPerSet) || d.discountPerSet <= 0) return 'Potongan harus rupiah bulat di atas nol.';
  const setPrice = d.productIds.reduce((sum, id) => sum + (prices[id] ?? 0), 0);
  if (d.discountPerSet >= setPrice) return 'Potongan harus lebih kecil dari harga satu paket.';
  return null;
}

/** Owner form check for an add-on deal. `regular` is each add-on variant's normal price. */
export function validateAddonDraft(d: Pick<AddonDeal, 'title' | 'productIds' | 'addonPrices' | 'maxAddons'>, regular: Record<string, Record<string, number>>, names: Record<string, string>) {
  if (!d.title.trim() || d.title.trim().length > 60) return 'Isi nama kombo (maksimal 60 karakter).';
  const [main, ...addons] = d.productIds;
  if (!main) return 'Pilih produk utama.';
  if (addons.length < 1 || addons.length > ADDON_MAX_PRODUCTS) return `Pilih 1 sampai ${ADDON_MAX_PRODUCTS} produk tambahan.`;
  if (!rupiah(d.maxAddons) || d.maxAddons > ADDON_MAX_UNITS) return `Jumlah produk tambahan per produk utama antara 1 dan ${ADDON_MAX_UNITS}.`;
  for (const pid of addons) {
    const entries = Object.entries(d.addonPrices[pid] ?? {});
    if (!entries.length) return `Nyalakan paling sedikit satu varian ${names[pid]}.`;
    if (entries.some(([sku, price]) => !rupiah(price) || price >= (regular[pid]?.[sku] ?? 0))) return `Harga kombo ${names[pid]} harus di bawah harga normal tiap variannya.`;
  }
  return null;
}

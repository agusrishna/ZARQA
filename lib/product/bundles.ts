// Mirrors functions/services/bundles.py; the server decides the saving.
export const BUNDLE_MIN_PRODUCTS = 2;
export const BUNDLE_MAX_PRODUCTS = 4;
export const BUNDLE_MAX_ACTIVE = 50;

export interface Bundle {
  id: string;
  title: string;
  productIds: string[];
  discountPerSet: number;
}

export function validBundle(id: string, data: Record<string, unknown> | undefined): Bundle | null {
  if (!data || data.isActive !== true) return null;
  const ids = data.productIds;
  const saving = data.discountPerSet;
  if (!Array.isArray(ids) || ids.length < BUNDLE_MIN_PRODUCTS || ids.length > BUNDLE_MAX_PRODUCTS) return null;
  if (new Set(ids).size !== ids.length || !ids.every((x) => typeof x === 'string' && x)) return null;
  if (!Number.isSafeInteger(saving) || (saving as number) <= 0) return null;
  return { id, title: String(data.title ?? ''), productIds: ids as string[], discountPerSet: saving as number };
}

export interface AppliedBundle { id: string; title: string; sets: number; saving: number }

export function bundleSavings(bundles: Bundle[], quantities: Record<string, number>) {
  const left = { ...quantities };
  const applied: AppliedBundle[] = [];
  let total = 0;
  const ordered = [...bundles].sort((a, b) => b.discountPerSet - a.discountPerSet || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const bundle of ordered) {
    const sets = Math.min(...bundle.productIds.map((pid) => left[pid] ?? 0));
    if (sets <= 0) continue;
    for (const pid of bundle.productIds) left[pid] -= sets;
    const saving = sets * bundle.discountPerSet;
    total += saving;
    applied.push({ id: bundle.id, title: bundle.title, sets, saving });
  }
  return { total, applied };
}

export const FLASH_NOT_IN_BUNDLES = 'Barang flash sale tidak dihitung untuk paket hemat.';

// Same as bundle_quantities on the server: flash sale units are already discounted.
export function bundleQuantitiesOf(lines: { productId: string; quantity: number; flashApplied?: boolean }[]) {
  return quantitiesOf(lines.filter((line) => !line.flashApplied));
}

export function quantitiesOf(lines: { productId: string; quantity: number }[]) {
  const out: Record<string, number> = {};
  for (const line of lines) out[line.productId] = (out[line.productId] ?? 0) + line.quantity;
  return out;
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

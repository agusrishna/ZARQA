import type { ProductVariant } from '@/lib/types/product';

export class StockEditConflict extends Error {}

function validStock(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

// Firestore rejects undefined fields, and an emptied variant price means the
// variant goes back to the product price.
function withPrice<T extends ProductVariant>(variant: T, price: number | undefined): T {
  const rest = { ...variant };
  delete rest.price;
  return price !== undefined && Number.isSafeInteger(price) && price > 0 ? { ...rest, price } : rest;
}

export function reconcileVariants(
  initial: ProductVariant[],
  edited: ProductVariant[],
  current: ProductVariant[],
): ProductVariant[] {
  const initialBySku = new Map(initial.map((variant) => [variant.sku, variant]));
  const currentBySku = new Map(current.map((variant) => [variant.sku, variant]));
  const editedSkus = new Set<string>();

  if (initialBySku.size !== initial.length || currentBySku.size !== current.length || edited.length === 0) {
    throw new StockEditConflict('Data varian berubah. Muat ulang produk sebelum menyimpan.');
  }
  for (const variant of initial) {
    if (!edited.some((candidate) => candidate.sku === variant.sku)) {
      throw new StockEditConflict('SKU lama tidak boleh diubah atau dihapus. Buat varian baru untuk SKU baru.');
    }
  }

  const merged = edited.map((variant) => {
    const sku = variant.sku.trim();
    if (!sku || sku !== variant.sku || editedSkus.has(sku) || !validStock(variant.stock)) {
      throw new StockEditConflict('SKU harus unik dan stok harus berupa bilangan bulat positif atau nol.');
    }
    editedSkus.add(sku);
    const original = initialBySku.get(sku);
    const latest = currentBySku.get(sku);
    if (!original) {
      if (latest) throw new StockEditConflict('SKU baru sudah dipakai. Muat ulang produk.');
      return withPrice({ ...variant, reserved: 0 }, variant.price);
    }
    if (!latest || !validStock(latest.stock) || !validStock(latest.reserved)) {
      throw new StockEditConflict('Data stok berubah. Muat ulang produk.');
    }
    const stockChanged = variant.stock !== original.stock;
    if (stockChanged && latest.stock !== original.stock) {
      throw new StockEditConflict('Stok berubah sejak halaman dibuka. Muat ulang sebelum mengatur stok.');
    }
    const stock = stockChanged ? variant.stock : latest.stock;
    if (stock < latest.reserved) {
      throw new StockEditConflict(`Stok ${sku} tidak boleh kurang dari ${latest.reserved} unit yang dipesan.`);
    }
    return withPrice({ ...latest, size: variant.size, color: variant.color, stock, reserved: latest.reserved }, variant.price);
  });

  // A second seller may have added a variant after this form was opened.
  return [...merged, ...current.filter((variant) => !initialBySku.has(variant.sku))];
}

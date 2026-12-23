import type { ProductVariant } from '@/lib/types/product';
import { cleanPoint, type Point } from '@/lib/shipping/point';

export const MAX_WAREHOUSES = 5; // MAX_WAREHOUSES in services/warehouses.py and the Firestore rules.

export interface Warehouse {
  id: string; name: string; originName: string; originPhone: string; originAddress: string;
  originAreaId: string; originAreaLabel: string; latitude?: number; longitude?: number;
}

export type WarehouseDraft = Omit<Warehouse, 'id' | 'latitude' | 'longitude'>;

export function parseWarehouse(draft: WarehouseDraft, point: Point | null, id: string): { warehouse: Warehouse } | { error: string } {
  const values = {
    name: draft.name.trim(), originName: draft.originName.trim(), originPhone: draft.originPhone.trim(),
    originAddress: draft.originAddress.trim(), originAreaId: draft.originAreaId, originAreaLabel: draft.originAreaLabel.slice(0, 160),
  };
  if (!values.name || values.name.length > 40) return { error: 'Isi nama gudang sampai 40 karakter.' };
  if (!values.originName || !/^[0-9+\s-]{8,20}$/.test(values.originPhone)) return { error: 'Isi nama kontak dan nomor telepon gudang.' };
  if (!values.originAddress) return { error: 'Isi alamat lengkap gudang.' };
  if (!values.originAreaId) return { error: 'Pilih kecamatan gudang.' };
  return { warehouse: { id, ...values, ...(cleanPoint(point) ?? {}) } };
}

/** Sets how many units of each SKU sit in each extra warehouse; the rest stay in the main one. */
export function placeStock(variants: ProductVariant[], shares: Record<string, Record<string, number>>): { variants: ProductVariant[] } | { error: string } {
  const placed: ProductVariant[] = [];
  for (const variant of variants) {
    const next = shares[variant.sku];
    if (!next) { placed.push(variant); continue; }
    const units = Object.values(next);
    if (units.some((n) => !Number.isSafeInteger(n) || n < 0)) return { error: `${variant.sku}: isi jumlah dengan angka bulat.` };
    if (units.reduce((a, b) => a + b, 0) > variant.stock) return { error: `${variant.sku}: jumlah di gudang tambahan melebihi stok (${variant.stock}).` };
    placed.push({ ...variant, at: { ...variant.at, ...next } });
  }
  return { variants: placed };
}

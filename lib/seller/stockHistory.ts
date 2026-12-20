export type StockReason = 'count' | 'staff_edit' | 'reserved' | 'released' | 'sold' | 'restocked' | 'added' | 'removed' | 'system';

export const REASON_LABEL: Record<StockReason, string> = {
  count: 'Stock opname',
  staff_edit: 'Diubah staf',
  reserved: 'Dipesan, menunggu bayar',
  released: 'Pesanan batal, stok kembali',
  sold: 'Terjual',
  restocked: 'Barang retur masuk stok',
  added: 'Varian baru',
  removed: 'Varian dihapus',
  system: 'Penyesuaian sistem',
};

export interface StockEntry {
  id: string;
  sku: string;
  size: string;
  color: string;
  stockBefore: number;
  stockAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  reason: StockReason;
  actorUid?: string | null;
  createdMs?: number;
}

export function reasonLabel(reason: string) {
  return REASON_LABEL[reason as StockReason] ?? REASON_LABEL.system;
}

// "Stok 10 → 8 · dipesan 0 → 2", leaving out what did not change.
export function describeChange(e: Pick<StockEntry, 'stockBefore' | 'stockAfter' | 'reservedBefore' | 'reservedAfter'>) {
  const parts = [];
  if (e.stockBefore !== e.stockAfter) parts.push(`Stok ${e.stockBefore} → ${e.stockAfter}`);
  if (e.reservedBefore !== e.reservedAfter) parts.push(`dipesan ${e.reservedBefore} → ${e.reservedAfter}`);
  const available = e.stockAfter - e.reservedAfter;
  parts.push(`tersedia ${Math.max(0, available)}`);
  return parts.join(' · ');
}

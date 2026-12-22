import type { Voucher } from '@/lib/types/voucher';

export const SCOPE_MAX = 50;

export interface VoucherLine { productId: string; sku: string; price: number; quantity: number }

export function inScope(voucher: Pick<Voucher, 'scope'>, item: { productId: string; sku: string }): boolean {
  return !voucher.scope || voucher.scope.some((entry) => entry.productId === item.productId && (!entry.skus || entry.skus.includes(item.sku)));
}

/** Goods total the voucher counts, less its share of the bundle savings. Mirrors functions/services/voucher_scope.py. */
export function voucherBase(voucher: Pick<Voucher, 'scope'>, lines: VoucherLine[], bundleSaving = 0): number {
  const sum = (list: VoucherLine[]) => list.reduce((total, line) => total + line.price * line.quantity, 0);
  const total = sum(lines);
  if (!voucher.scope) return total - bundleSaving;
  const goods = sum(lines.filter((line) => inScope(voucher, line)));
  if (!goods) return 0;
  // Rounded up; BigInt keeps the product exact for very large carts.
  const share = (BigInt(bundleSaving) * BigInt(goods) + BigInt(total) - BigInt(1)) / BigInt(total);
  return goods - Number(share);
}

/** "Khusus Gamis Aisyah (2 varian) +1 produk", or null for a voucher on everything. */
export function scopeLabel(voucher: Pick<Voucher, 'scope'>): string | null {
  const [first, ...rest] = voucher.scope ?? [];
  if (!first) return null;
  return `Khusus ${first.name}${first.skus ? ` (${first.skus.length} varian)` : ''}${rest.length ? ` +${rest.length} produk` : ''}`;
}

import type { Voucher } from '@/lib/types/voucher';

export function calcVoucherDiscount(voucher: Voucher, subtotal: number): number {
  if (subtotal < voucher.minSpend) return 0;
  const raw =
    voucher.discountType === 'percentage' ? (subtotal * voucher.discountValue) / 100 : voucher.discountValue;
  const capped = voucher.maxDiscount ? Math.min(raw, voucher.maxDiscount) : raw;
  return Math.min(Math.floor(capped), subtotal);
}

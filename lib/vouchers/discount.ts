import type { Voucher } from '@/lib/types/voucher';

export const isShippingVoucher = (voucher: Voucher) => voucher.kind === 'shipping';

/** What a shipping voucher takes off the fee; its minimum spend counts goods. */
export function calcShippingDiscount(voucher: Voucher, goods: number, shippingFee: number): number {
  return goods < voucher.minSpend ? 0 : calcVoucherDiscount({ ...voucher, minSpend: 0 }, shippingFee);
}

export function calcVoucherDiscount(voucher: Voucher, subtotal: number): number {
  if (subtotal < voucher.minSpend) return 0;
  const raw =
    voucher.discountType === 'percentage' ? (subtotal * voucher.discountValue) / 100 : voucher.discountValue;
  const capped = voucher.maxDiscount ? Math.min(raw, voucher.maxDiscount) : raw;
  return Math.min(Math.floor(capped), subtotal);
}

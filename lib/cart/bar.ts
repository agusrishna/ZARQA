import { calcVoucherDiscount, isShippingVoucher } from '@/lib/vouchers/discount';
import type { Voucher } from '@/lib/types/voucher';

/** A stable key for one cart line. */
export function lineKey(item: { productId: string; sku: string }) {
  return JSON.stringify([item.productId, item.sku]);
}

/** The voucher that saves the most on what it counts, as Shopee preselects it. */
export function bestVoucher(vouchers: Voucher[], baseOf: (voucher: Voucher) => number): Voucher | null {
  let best: Voucher | null = null;
  let bestDiscount = 0;
  for (const voucher of vouchers) {
    if (isShippingVoucher(voucher)) continue; // Applied at checkout, once the fee is known.
    const discount = calcVoucherDiscount(voucher, baseOf(voucher));
    if (discount > bestDiscount) {
      best = voucher;
      bestDiscount = discount;
    }
  }
  return best;
}

/** Checkout link carrying the cart's voucher and points choice. */
export function checkoutHref(voucherCode: string | null, usePoints: boolean) {
  const params = new URLSearchParams({ mode: 'cart' });
  if (voucherCode) params.set('voucher', voucherCode);
  if (usePoints) params.set('points', '1');
  return `/checkout?${params}`;
}

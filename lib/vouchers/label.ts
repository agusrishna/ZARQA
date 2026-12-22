import { formatRupiah } from '@/lib/format';
import type { Voucher } from '@/lib/types/voucher';

/** "Diskon 10%", "Potongan ongkir Rp10.000" or "Gratis ongkir". */
export function voucherLabel(voucher: Pick<Voucher, 'kind' | 'discountType' | 'discountValue' | 'maxDiscount'>): string {
  const shipping = voucher.kind === 'shipping';
  const percent = voucher.discountType === 'percentage';
  if (shipping && percent && voucher.discountValue === 100 && !voucher.maxDiscount) return 'Gratis ongkir';
  return `${shipping ? 'Potongan ongkir' : 'Diskon'} ${percent ? `${voucher.discountValue}%` : formatRupiah(voucher.discountValue)}`;
}

export const minSpendLabel = (minSpend: number) => (minSpend > 0 ? `Min. belanja ${formatRupiah(minSpend)}` : 'Tanpa minimum belanja');

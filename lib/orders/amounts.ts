import type { Order } from '@/lib/types/order';

export interface AmountLine {
  label: string;
  amount: number;
  discount?: boolean;
}

// Lines between the items and the total, in the order checkout applies them.
// Zero discounts are left out; shipping always shows.
export function orderAmountLines(financials: Order['financials']): AmountLine[] {
  const lines: AmountLine[] = [{ label: 'Ongkir', amount: financials.shipping_fee }];
  const discounts: Array<[string, number | undefined]> = [
    ['Voucher ongkir', financials.shipping_discount],
    ['Paket hemat', financials.bundle_discount],
    ['Diskon voucher', financials.discount],
    ['Poin', financials.points_discount],
  ];
  for (const [label, amount] of discounts) {
    if (amount && amount > 0) lines.push({ label, amount: -amount, discount: true });
  }
  if (financials.cod_fee) lines.push({ label: 'Biaya penanganan COD', amount: financials.cod_fee });
  return lines;
}

// True when subtotal plus every line equals the stored total.
export function amountsReconcile(financials: Order['financials']) {
  return financials.subtotal + orderAmountLines(financials).reduce((sum, line) => sum + line.amount, 0) === financials.total;
}

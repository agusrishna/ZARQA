import { jakartaDate, periodDayList, type FinancePeriod } from '@/lib/seller/financePeriod';
import { toEpochSeconds } from '@/lib/firestoreTime';
import { isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';

export interface FinanceTotals {
  orders: number;
  subtotal: number;
  shipping: number;
  discount: number;
  shippingDiscount: number;
  codFee: number;
  // Part of total the courier collected: Biteship pays it out, not Midtrans.
  codTotal: number;
  bundleDiscount: number;
  pointsDiscount: number;
  total: number;
}

export interface FinanceSummary {
  paid: FinanceTotals;
  // Paid, then cancelled: money ZARQA still owes back through a manual refund.
  cancelledAfterPayment: FinanceTotals;
  daily: Array<{ day: string; orders: number; total: number }>;
}

type FinanceOrder = Pick<Order, 'status' | 'financials' | 'payment'>;

function totals(orders: FinanceOrder[]): FinanceTotals {
  const sum = (pick: (f: Order['financials']) => number | undefined) => orders.reduce((n, o) => n + (pick(o.financials) ?? 0), 0);
  return {
    orders: orders.length,
    subtotal: sum((f) => f.subtotal), shipping: sum((f) => f.shipping_fee), discount: sum((f) => f.discount), shippingDiscount: sum((f) => f.shipping_discount),
    bundleDiscount: sum((f) => f.bundle_discount), pointsDiscount: sum((f) => f.points_discount), total: sum((f) => f.total),
    codFee: sum((f) => f.cod_fee), codTotal: orders.reduce((n, o) => n + (isCod(o) ? o.financials.total : 0), 0),
  };
}

export function summarizePaidOrders(orders: FinanceOrder[], period: FinancePeriod): FinanceSummary {
  const days = new Map(periodDayList(period).map((day) => [day, { day, orders: 0, total: 0 }]));
  for (const order of orders) {
    const row = days.get(jakartaDate(new Date((toEpochSeconds(order.payment.paid_at) ?? 0) * 1000)));
    if (row) { row.orders += 1; row.total += order.financials.total; }
  }
  return {
    paid: totals(orders),
    cancelledAfterPayment: totals(orders.filter((o) => o.status === 'cancelled')),
    daily: [...days.values()],
  };
}

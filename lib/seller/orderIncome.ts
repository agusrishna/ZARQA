import type { Order } from '@/lib/types/order';
import type { FinanceEntry } from '@/lib/seller/financeEntries';

export type RecordedEntry = FinanceEntry & { voidedAt?: unknown };

/**
 * What the shop keeps of one order: what the buyer pays, less the costs recorded
 * against its number. A cost that is not recorded is null, never guessed.
 */
export function orderIncome(order: Pick<Order, 'financials'>, entries: RecordedEntry[]) {
  const live = entries.filter((entry) => !entry.voidedAt);
  const sum = (...kinds: FinanceEntry['kind'][]) => {
    const found = live.filter((entry) => kinds.includes(entry.kind));
    return found.length ? found.reduce((total, entry) => total + entry.amount, 0) : null;
  };
  const courier = sum('courier');
  const gatewayFee = sum('gateway_fee');
  const income = order.financials.total - (courier ?? 0) - (gatewayFee ?? 0);
  // Refunds and other costs written for this order change the final amount.
  const adjustment = -(sum('refund', 'other') ?? 0) || 0;
  return { courier, gatewayFee, income, adjustment, final: income + adjustment };
}

import { formatRupiah } from '@/lib/format';
import { orderAmountLines } from '@/lib/orders/amounts';
import type { Order } from '@/lib/types/order';

// Shipping and every discount, then the total, so the lines add up to what was paid.
export function OrderAmounts({ financials }: { financials: Order['financials'] }) {
  return (
    <>
      {orderAmountLines(financials).map((line, index) => (
        <div key={line.label}
          className={`flex justify-between text-sm ${line.discount ? 'text-accent' : 'text-neutral-600'} ${index === 0 ? 'border-t border-neutral-200 pt-2' : ''}`}>
          <span>{line.label}</span>
          <span>{line.amount < 0 ? `-${formatRupiah(-line.amount)}` : formatRupiah(line.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between font-semibold text-neutral-900">
        <span>Total</span>
        <span>{formatRupiah(financials.total)}</span>
      </div>
    </>
  );
}

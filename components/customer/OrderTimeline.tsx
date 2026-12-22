import { Check } from 'lucide-react';
import type { Order } from '@/lib/types/order';
import { cn } from '@/lib/cn';

const STEPS: Array<{ key: Order['status']; label: string }> = [
  { key: 'awaiting_payment', label: 'Menunggu Pembayaran' },
  { key: 'paid', label: 'Dibayar' },
  { key: 'processing', label: 'Diproses' },
  { key: 'shipped', label: 'Dikirim' },
  { key: 'completed', label: 'Selesai' },
];

const COD_STEPS: typeof STEPS = [
  { key: 'paid', label: 'Pesanan Dibuat' },
  { key: 'processing', label: 'Diproses' },
  { key: 'shipped', label: 'Dikirim' },
  { key: 'completed', label: 'Selesai' },
];

export function OrderTimeline({ order }: { order: Order }) {
  if (order.status === 'cancelled') {
    return (
      <div className="rounded-lg border border-neutral-200 p-3 text-sm font-medium text-neutral-500">
        Pesanan dibatalkan
      </div>
    );
  }

  const steps = order.payment.method === 'cod' && order.payment.status !== 'pending' ? COD_STEPS : STEPS;
  const currentIndex = steps.findIndex((s) => s.key === order.status);

  return (
    <div className="flex items-start justify-between rounded-lg border border-neutral-200 p-3">
      {steps.map((step, i) => {
        const done = i <= currentIndex;
        return (
          <div key={step.key} className="flex flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <div className={cn('h-px flex-1', i === 0 ? 'invisible' : done ? 'bg-neutral-900' : 'bg-neutral-200')} />
              <div
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                  done ? 'bg-neutral-900 text-white' : 'bg-neutral-200 text-neutral-400'
                )}
              >
                {done ? <Check size={12} /> : null}
              </div>
              <div className={cn('h-px flex-1', i === steps.length - 1 ? 'invisible' : done ? 'bg-neutral-900' : 'bg-neutral-200')} />
            </div>
            <p className={cn('mt-1 text-[10px]', done ? 'text-neutral-900' : 'text-neutral-400')}>{step.label}</p>
          </div>
        );
      })}
    </div>
  );
}

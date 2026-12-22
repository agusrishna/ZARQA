import type { Order } from '@/lib/types/order';
import { formatShippingTime, shippingHistory, shippingLabel, shippingNeedsAttention } from '@/lib/shipping/status';

const HELP: Record<string, string> = {
  on_hold: 'Kurir menahan paket sementara. Kami memantau dan akan melanjutkan pengiriman.',
  courier_not_found: 'Belum ada kurir yang mengambil paket. Toko akan mengatur ulang pengiriman.',
  return_in_transit: 'Paket sedang dikembalikan ke toko. Toko akan menghubungi Anda untuk tindak lanjut.',
  returned: 'Paket sudah kembali ke toko. Toko akan menghubungi Anda untuk pengiriman ulang atau pengembalian dana.',
  rejected: 'Pengiriman tidak dapat dilanjutkan. Toko akan menghubungi Anda untuk tindak lanjut.',
  cancelled: 'Kurir membatalkan pengiriman ini. Toko akan menghubungi Anda untuk pengiriman ulang atau pengembalian dana.',
  disposed: 'Pengiriman tidak dapat dilanjutkan. Toko akan menghubungi Anda untuk tindak lanjut.',
};

export function ShippingStatus({ order }: { order: Order }) {
  if (order.payment.status !== 'paid') return null;
  if (order.status === 'cancelled') {
    if (order.shipping.followup?.action !== 'refund') return null;
    return (
      <section aria-label="Status pengiriman" className="rounded-lg border border-neutral-200 p-3 text-sm">
        <p className="font-semibold text-neutral-900">Pengiriman tidak dilanjutkan</p>
        <p className="mt-1 text-xs text-neutral-600">Toko membatalkan pesanan ini. Status pengembalian dananya ada di bagian Refund.</p>
      </section>
    );
  }
  const history = shippingHistory(order);
  const problem = shippingNeedsAttention(order.shipping);
  return (
    <section aria-label="Status pengiriman" className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <p className="text-xs text-neutral-500">Status pengiriman</p>
      <p className={problem ? 'font-semibold text-amber-800' : 'font-semibold text-neutral-900'}>
        {shippingLabel(order.shipping)}
      </p>
      {problem && (
        <p role="status" className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          {HELP[order.shipping.provider_status ?? '']}
        </p>
      )}
      {history.length > 0 && (
        <ol aria-label="Riwayat pengiriman" className="space-y-1 border-t border-neutral-100 pt-2">
          {history.map((entry, i) => (
            <li key={`${entry.at}-${i}`} className="flex justify-between gap-2 text-xs">
              <span className={i === 0 ? 'text-neutral-900' : 'text-neutral-500'}>{entry.label}</span>
              <span className="shrink-0 text-neutral-400">{formatShippingTime(entry.at)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

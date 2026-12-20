import Link from 'next/link';
import type { Order } from '@/lib/types/order';
import { shippingLabel, shippingNeedsAttention } from '@/lib/shipping/status';
import { canPrintLabel, canRequestPickup } from '@/lib/seller/bulkActions';
import { needsPreparationReview } from '@/lib/seller/orderAttention';

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

export function OrdersTable({
  orders,
  selected,
  onToggle,
  onToggleAll,
  nowSeconds,
}: {
  orders: Order[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  nowSeconds: number;
}) {
  const eligible = orders.filter((order) => canRequestPickup(order) || canPrintLabel(order));
  const allSelected = eligible.length > 0 && eligible.every((order) => selected.has(order.id));

  return (
    <>
    <div className="space-y-3 lg:hidden">
      {orders.map((order) => {
        const actionable = canRequestPickup(order) || canPrintLabel(order);
        return <article key={order.id} className="rounded-xl border border-neutral-200 bg-white p-4 text-sm shadow-sm">
          <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-3">
            <div className="min-w-0"><p className="text-xs text-neutral-600">Pesanan</p><Link href={`/seller/orders/${order.id}`} className="break-all font-mono text-xs font-semibold text-accent underline">{order.id}</Link></div>
            <input type="checkbox" aria-label={`Pilih pesanan ${order.id}`} checked={selected.has(order.id)} onChange={() => onToggle(order.id)} disabled={!actionable} className="mt-1 size-5 shrink-0" />
          </div>
          <div className="grid gap-2 py-3">
            <div className="flex justify-between gap-3"><span className="text-neutral-600">Pelanggan</span><span className="max-w-[60%] truncate font-medium text-neutral-900">{order.shipping.customer_name}</span></div>
            <div className="flex justify-between gap-3"><span className="text-neutral-600">Total</span><span className="font-semibold text-neutral-900">{formatRupiah(order.financials.total)}</span></div>
            <div className="flex justify-between gap-3"><span className="text-neutral-600">Pembayaran</span><span className="font-medium text-neutral-900">{order.payment.status}</span></div>
            <div className="flex justify-between gap-3"><span className="text-neutral-600">Pengiriman</span><span className="text-right font-medium text-neutral-900">{shippingLabel(order.shipping)}</span></div>
          </div>
          {shippingNeedsAttention(order.shipping) && <p className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Perlu tindakan</p>}
          {order.shipping.waybill_number && <p className="mt-2 break-all font-mono text-xs text-neutral-600">Resi {order.shipping.waybill_number}</p>}
          <Link href={`/seller/orders/${order.id}`} className="mt-3 inline-flex min-h-10 items-center font-semibold text-accent underline">Lihat detail dan tindakan</Link>
        </article>;
      })}
      {orders.length === 0 && <p className="rounded-lg border border-neutral-200 bg-white p-6 text-center text-neutral-600">Belum ada pesanan.</p>}
    </div>
    <div className="hidden overflow-x-auto rounded-lg border border-neutral-200 lg:block">
      <table className="w-full text-sm">
        <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
          <tr>
            <th className="w-10 p-3">
              <input type="checkbox" aria-label="Pilih semua pesanan yang bisa diproses di halaman ini" checked={allSelected} onChange={onToggleAll} disabled={eligible.length === 0} />
            </th>
            <th className="p-3">No. Pesanan</th>
            <th className="p-3">Pelanggan</th>
            <th className="p-3">Total</th>
            <th className="p-3">Pembayaran</th>
            <th className="p-3">Pengiriman</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="border-t border-neutral-100">
              <td className="p-3">
                <input
                  type="checkbox"
                  aria-label={`Pilih pesanan ${order.id}`}
                  checked={selected.has(order.id)}
                  onChange={() => onToggle(order.id)}
                  disabled={!canRequestPickup(order) && !canPrintLabel(order)}
                />
              </td>
              <td className="p-3">
                <Link href={`/seller/orders/${order.id}`} className="font-mono text-xs underline">
                  {order.id}
                </Link>
              </td>
              <td className="p-3">{order.shipping.customer_name}</td>
              <td className="p-3">{formatRupiah(order.financials.total)}</td>
              <td className="p-3">{order.payment.status}</td>
              <td className="p-3">
                {shippingLabel(order.shipping)}
                {shippingNeedsAttention(order.shipping) && (
                  <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Perlu tindakan</span>
                )}
                {needsPreparationReview(order, nowSeconds) && (
                  <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-900">Belum diproses 24 jam sejak lunas</span>
                )}
                {order.shipping.waybill_number && (
                  <span className="ml-1 font-mono text-xs text-neutral-500">({order.shipping.waybill_number})</span>
                )}
              </td>
            </tr>
          ))}
          {orders.length === 0 && (
            <tr>
              <td colSpan={6} className="p-6 text-center text-neutral-400">
                Belum ada pesanan.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
    </>
  );
}

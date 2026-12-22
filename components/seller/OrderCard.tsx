'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check, Copy, MessageCircle } from 'lucide-react';
import type { Order } from '@/lib/types/order';
import { formatRupiah } from '@/lib/format';
import { ORDER_STATUS_LABEL, orderNote } from '@/lib/seller/orderTabs';
import { canRefundShipment, shippingLabel, shippingNeedsAttention } from '@/lib/shipping/status';
import { isCod } from '@/lib/payment/cod';
import { canPrintLabel, canRequestPickup } from '@/lib/seller/bulkActions';
import { Avatar, Thumb } from '@/components/seller/SellerUi';
import { cn } from '@/lib/cn';

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <p className="flex items-center justify-between gap-3 text-xs text-neutral-600">
      <span className="shrink-0">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-mono text-neutral-800">{value}</span>
        <button type="button" aria-label={`Salin ${label}`} className="-m-2 shrink-0 p-2 text-accent"
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}>
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
      </span>
    </p>
  );
}

const primary = 'inline-flex min-h-10 items-center rounded-md bg-accent px-4 text-sm font-semibold text-white disabled:opacity-40';
const secondary = 'inline-flex min-h-10 items-center gap-1.5 rounded-md border border-neutral-300 px-4 text-sm font-medium text-neutral-800';

export function OrderCard({ order, nowSeconds, selected, onToggle, onPickup, busy, canChat }: {
  order: Order; nowSeconds: number; selected?: boolean; onToggle?: (id: string) => void;
  onPickup?: (order: Order) => void; busy?: boolean; canChat: boolean;
}) {
  const [open, setOpen] = useState(false);
  const href = `/seller/orders/${encodeURIComponent(order.id)}`;
  const note = orderNote(order, nowSeconds);
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const visible = open ? order.items : order.items.slice(0, 1);
  const pickup = canRequestPickup(order);
  // Without a courier there is nothing to stick the label on: decide first.
  const stuck = canRefundShipment(order);
  const label = canPrintLabel(order) && !stuck;
  const selectable = onToggle && (pickup || label);

  return (
    <article aria-label={`Pesanan ${order.id}`} className="rounded-xl bg-white">
      <div className="flex items-center gap-2 px-4 pt-3">
        {selectable && <input type="checkbox" aria-label={`Pilih pesanan ${order.id}`} checked={Boolean(selected)} onChange={() => onToggle(order.id)} className="size-5 shrink-0 accent-[var(--accent)]" />}
        <Avatar name={order.shipping.customer_name || 'P'} />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">{order.shipping.customer_name}</p>
        <p className="shrink-0 text-sm text-accent">{shippingNeedsAttention(order.shipping) ? shippingLabel(order.shipping) : ORDER_STATUS_LABEL[order.status]}</p>
      </div>

      <ul className="mt-2 px-4">
        {visible.map((item, index) => (
          <li key={`${item.sku}-${index}`}>
            <Link href={href} className="flex gap-3 border-b border-neutral-100 py-2">
              <Thumb src={item.image} size={64} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="line-clamp-1 text-neutral-900">{item.name}</span>
                <span className="flex justify-between gap-2 text-neutral-600"><span className="truncate">{[item.color, item.size].filter(Boolean).join(', ')}</span><span>×{item.quantity}</span></span>
                <span className="block text-right text-neutral-900">{formatRupiah(item.price_at_purchase)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {order.items.length > 1 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full border-b border-neutral-100 py-2 text-xs text-neutral-600">
          {open ? 'Tampilkan lebih sedikit' : `Lihat ${order.items.length - 1} produk lagi`}
        </button>
      )}

      <p className="flex justify-between gap-3 border-b border-neutral-100 px-4 py-2.5 text-sm">
        <span className="text-neutral-600">{units} barang{isCod(order) && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent">COD</span>}</span>
        <span className="text-neutral-900">Total pembayaran: <strong className="font-semibold text-accent">{formatRupiah(order.financials.total)}</strong></span>
      </p>

      <div className="grid gap-3 px-4 py-3">
        <p className={cn('text-sm', note.urgent ? 'font-medium text-red-700' : 'text-neutral-700')}>{note.text}</p>
        <div className="flex flex-wrap justify-end gap-2">
          {canChat && <Link href={`/seller/messages/${encodeURIComponent(order.id)}`} className={secondary}><MessageCircle size={16} aria-hidden="true" />Chat</Link>}
          {label && <a href={`/seller/orders/print-awb?ids=${encodeURIComponent(order.id)}`} target="_blank" rel="noopener noreferrer" className={order.status === 'processing' ? primary : secondary}>Cetak Label</a>}
          {pickup && onPickup ? <button type="button" disabled={busy} onClick={() => onPickup(order)} className={primary}>Atur Pengiriman</button>
            : !(label && order.status === 'processing') && <Link href={href} className={note.urgent ? primary : secondary}>{stuck ? 'Tindak Lanjuti' : 'Lihat Rincian'}</Link>}
        </div>
      </div>

      <div className="grid gap-1.5 border-t border-neutral-100 px-4 py-3">
        <CopyValue label="No. Pesanan" value={order.id} />
        {order.shipping.waybill_number && <CopyValue label="No. Resi" value={order.shipping.waybill_number} />}
      </div>
    </article>
  );
}

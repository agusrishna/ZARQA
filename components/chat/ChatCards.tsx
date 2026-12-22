'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { Check, Copy, TicketPercent } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { SharedProduct } from '@/components/chat/SharedProduct';
import type { MessageSender } from '@/lib/data/shopChat';
import type { ChatCard } from '@/lib/chat/room';
import { formatRupiah } from '@/lib/format';
import { ORDER_STATUS_LABEL } from '@/lib/chat/replyTemplates';
import type { Order } from '@/lib/types/order';
import type { Voucher } from '@/lib/types/voucher';
import { minSpendLabel, voucherLabel } from '@/lib/vouchers/label';
import { scopeLabel } from '@/lib/vouchers/scope';

function useLiveDoc<T>(path: string) {
  const [state, setState] = useState<{ path?: string; data?: T | null }>({});
  useEffect(() => onSnapshot(doc(db, path), (snapshot) => setState({ path, data: (snapshot.data() as T | undefined) ?? null }), () => setState({ path, data: null })), [path]);
  return state.path === path ? state.data : undefined;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" aria-label={label} onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})} className="flex size-9 shrink-0 items-center justify-center text-accent">
      {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
    </button>
  );
}

/** First product, total and status of an order, for lists and prompts. */
export function OrderLine({ order }: { order: Pick<Order, 'items' | 'financials' | 'status'> }) {
  const first = order.items[0];
  return (
    <span className="flex min-w-0 flex-1 gap-3">
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded bg-neutral-100">{first?.image && <Image src={first.image} alt="" fill sizes="56px" className="object-cover" />}</span>
      <span className="min-w-0 text-left text-sm">
        <span className="block truncate text-neutral-900">{first?.name}</span>
        <span className="block text-neutral-600">{order.items.length} produk · {formatRupiah(order.financials.total)}</span>
        <span className="block font-medium text-accent">{ORDER_STATUS_LABEL[order.status]}</span>
      </span>
    </span>
  );
}

function OrderCard({ id, viewer }: { id: string; viewer: MessageSender }) {
  const order = useLiveDoc<Order>(`orders/${id}`);
  return (
    <span className="block w-64 max-w-full">
      <Link href={`${viewer === 'staff' ? '/seller' : ''}/orders/${encodeURIComponent(id)}`} className="flex rounded-lg bg-white p-2">
        {order ? <OrderLine order={order} /> : <span className="text-sm text-neutral-600">{order === null ? 'Pesanan tidak dapat dibuka.' : 'Memuat pesanan…'}</span>}
      </Link>
      <span className="flex items-center text-xs text-neutral-600"><span className="min-w-0 flex-1 truncate">No. {id}</span><CopyButton text={id} label="Salin nomor pesanan" /></span>
    </span>
  );
}

function VoucherCard({ code }: { code: string }) {
  const voucher = useLiveDoc<Voucher>(`vouchers/${code}`);
  const [now] = useState(() => Date.now());
  if (!voucher) return <span className="block text-sm text-neutral-600">{voucher === null ? `Voucher ${code} sudah tidak ada.` : 'Memuat voucher…'}</span>;
  const live = voucher.isActive && voucher.expiresAt > now;
  return (
    <span className="flex w-64 max-w-full items-center gap-2 rounded-lg bg-white p-2 text-sm">
      <TicketPercent size={30} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-neutral-900">{voucherLabel(voucher)}</span>
        <span className="block text-xs text-neutral-600">{minSpendLabel(voucher.minSpend)}</span>
        {scopeLabel(voucher) && <span className="block text-xs text-neutral-600">{scopeLabel(voucher)}</span>}
        <span className="block truncate text-xs font-medium text-accent">{live ? code : 'Sudah berakhir'}</span>
      </span>
      {live && <CopyButton text={code} label={`Salin kode ${code}`} />}
    </span>
  );
}

export function MessageCard({ card, viewer }: { card: ChatCard; viewer: MessageSender }) {
  if (card.type === 'order') return <OrderCard id={card.id} viewer={viewer} />;
  if (card.type === 'voucher') return <VoucherCard code={card.id} />;
  return <SharedProduct productId={card.id} />;
}

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, NotebookPen } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { useOrderChatThreads } from '@/lib/data/orderChat';
import { useOrdersById } from '@/lib/data/orderLookup';
import { isShopRoom } from '@/lib/chat/room';
import { Avatar, EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

// Today shows the time, older conversations the date.
function timeLabel(date: Date | undefined) {
  if (!date) return '';
  const day = (d: Date) => d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Asia/Jakarta' });
  return day(date) === day(new Date()) ? date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : day(date);
}

export default function SellerMessagesPage() {
  const { hasRole, loading } = useRole();
  const [onlyAwaiting, setOnlyAwaiting] = useState(false);
  const [pages, setPages] = useState(1);

  if (loading) return <Loading />;
  if (!hasRole('customer_support', 'operations')) return <p className="text-neutral-700">Halaman ini khusus staf layanan pelanggan.</p>;
  return <Inbox onlyAwaiting={onlyAwaiting} pages={pages}
    onFilter={(value) => { setOnlyAwaiting(value); setPages(1); }} onMore={() => setPages((n) => n + 1)} />;
}

function Inbox({ onlyAwaiting, pages, onFilter, onMore }: {
  onlyAwaiting: boolean; pages: number; onFilter: (value: boolean) => void; onMore: () => void;
}) {
  const { threads, more, error } = useOrderChatThreads(onlyAwaiting, pages);
  const orders = useOrdersById(threads?.map((thread) => thread.orderId).filter((id) => !isShopRoom(id)) ?? []);

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Chat pembeli</h1>
      <div className="flex items-center justify-between gap-3">
        <label className="relative flex items-center text-sm font-medium text-neutral-900">
          <span className="sr-only">Saring chat</span>
          <select value={onlyAwaiting ? 'awaiting' : 'all'} onChange={(event) => onFilter(event.target.value === 'awaiting')} className="appearance-none bg-transparent py-2 pl-1 pr-6">
            <option value="all">Semua</option><option value="awaiting">Belum dibalas</option>
          </select>
          <ChevronDown size={16} className="pointer-events-none absolute right-0" aria-hidden="true" />
        </label>
        <Link href="/seller/messages/templates" className="flex items-center gap-1.5 text-sm text-accent"><NotebookPen size={16} aria-hidden="true" />Template balasan</Link>
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !threads ? <Loading>Memuat chat…</Loading> : threads.length === 0 ? (
        <EmptyState title={onlyAwaiting ? 'Semua chat sudah dibalas' : 'Belum ada chat'}>Pertanyaan pembeli tentang produk dan pesanannya muncul di sini.</EmptyState>
      ) : (
        <ul aria-label="Daftar percakapan" className="-mx-3 bg-white lg:mx-0 lg:rounded-xl">
          {threads.map((thread) => {
            const order = orders[thread.orderId];
            const name = order?.shipping.customer_name ?? thread.buyerName ?? 'Pembeli';
            return (
              <li key={thread.id}>
                <Link href={`/seller/messages/${encodeURIComponent(thread.orderId)}`} className="flex items-center gap-3 pl-4">
                  <Avatar name={name} size={44} />
                  <span className="min-w-0 flex-1 border-b border-neutral-100 py-3 pr-4">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-neutral-900">{name}</span>
                      <span className="shrink-0 text-xs text-neutral-500">{timeLabel(thread.lastMessageAt?.toDate())}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-neutral-600">
                      <span className="truncate">{thread.lastSender === 'staff' && 'Anda: '}{thread.lastText}</span>
                      {thread.awaitingReply && <span className="size-2.5 shrink-0 rounded-full bg-red-600"><span className="sr-only">Belum dibalas</span></span>}
                    </span>
                    <span className="block truncate text-xs text-neutral-500">{isShopRoom(thread.orderId) ? 'Tanya sebelum membeli' : order?.items[0]?.name ?? thread.orderId}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more && <button type="button" onClick={onMore} className="justify-self-center rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm">Muat lebih banyak</button>}
    </section>
  );
}

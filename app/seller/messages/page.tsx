'use client';

import Link from 'next/link';
import { useState } from 'react';
import { NotebookPen, Search, Settings } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { useChatInbox } from '@/lib/data/shopChat';
import { useAnswerRate } from '@/lib/data/chatSettings';
import { useOrdersById } from '@/lib/data/orderLookup';
import { RATE_DAYS, durationLabel } from '@/lib/chat/answerRate';
import { clockLabel, dayLabel, searchThreads } from '@/lib/chat/room';
import { Avatar, EmptyState, ErrorNote, Loading, PillButton, PillRow } from '@/components/seller/SellerUi';

export default function SellerMessagesPage() {
  const { hasRole, loading } = useRole();
  if (loading) return <Loading />;
  if (!hasRole('customer_support', 'operations')) return <p className="text-neutral-700">Halaman ini khusus staf layanan pelanggan.</p>;
  return <Inbox />;
}

function Inbox() {
  const [onlyAwaiting, setOnlyAwaiting] = useState(false);
  const [pages, setPages] = useState(1);
  const [search, setSearch] = useState('');
  const [nowMs] = useState(() => Date.now());
  const text = search.trim();
  const { threads, more, error } = useChatInbox(onlyAwaiting, pages, !!text);
  // Conversations from before names were kept take the name from their order.
  const orders = useOrdersById(threads?.filter((t) => !t.buyerName).flatMap((t) => t.orderIds?.slice(-1) ?? []) ?? []);
  const named = threads?.map((t) => ({ ...t, buyerName: t.buyerName ?? orders[t.orderIds?.at(-1) ?? '']?.shipping.customer_name }));
  const rows = named && (text ? searchThreads(named, text) : named);
  const rate = useAnswerRate(true).data;

  return (
    <section className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Chat pembeli</h1>
      <label className="flex items-center gap-2 rounded-lg bg-white px-3">
        <Search size={18} className="text-neutral-500" aria-hidden="true" /><span className="sr-only">Cari chat</span>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama pembeli, nomor pesanan, atau pesan" className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none" />
      </label>
      <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
        <p className="min-w-0 text-neutral-700">
          {rate?.percent == null ? 'Persentase chat dibalas muncul setelah ada chat baru' : <><span className="font-semibold text-accent">{rate.percent}%</span> chat dibalas</>}
          <span className="block text-xs text-neutral-600">{rate?.averageSeconds ? `Rata-rata ${durationLabel(rate.averageSeconds)} · ` : ''}Dibalas staf dalam 12 jam, {RATE_DAYS} hari terakhir</span>
        </p>
        <span className="flex shrink-0">
          <Link href="/seller/messages/templates" aria-label="Template balasan" className="flex size-11 items-center justify-center text-accent"><NotebookPen size={20} aria-hidden="true" /></Link>
          <Link href="/seller/messages/settings" aria-label="Pengaturan chat" className="flex size-11 items-center justify-center text-accent"><Settings size={20} aria-hidden="true" /></Link>
        </span>
      </div>
      <PillRow label="Saring chat">
        <PillButton active={!onlyAwaiting} onClick={() => { setOnlyAwaiting(false); setPages(1); }}>Semua</PillButton>
        <PillButton active={onlyAwaiting} onClick={() => { setOnlyAwaiting(true); setPages(1); }}>Belum dibalas</PillButton>
      </PillRow>
      {error ? <ErrorNote>{error}</ErrorNote> : !rows ? <Loading>Memuat chat…</Loading> : rows.length === 0 ? (
        <EmptyState title={text ? 'Chat tidak ditemukan' : onlyAwaiting ? 'Semua chat sudah dibalas' : 'Belum ada chat'}>{text ? 'Coba nama atau nomor pesanan lain.' : 'Pertanyaan pembeli tentang produk dan pesanannya muncul di sini.'}</EmptyState>
      ) : (
        <ul aria-label="Daftar percakapan" className="-mx-3 bg-white lg:mx-0 lg:rounded-xl">
          {rows.map((thread) => {
            const name = thread.buyerName ?? 'Pembeli';
            const day = dayLabel(thread.lastAt, nowMs);
            return (
              <li key={thread.userId}>
                <Link href={`/seller/messages/${encodeURIComponent(`shop-${thread.userId}`)}`} className="flex items-center gap-3 pl-4">
                  <Avatar name={name} size={44} />
                  <span className="min-w-0 flex-1 border-b border-neutral-100 py-3 pr-4">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-neutral-900">{name}</span>
                      <span className="shrink-0 text-xs text-neutral-600">{thread.lastAt ? (day === 'Hari ini' ? clockLabel(thread.lastAt) : day) : ''}</span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-sm text-neutral-600">
                      <span className="truncate">{thread.lastSender === 'staff' && 'Anda: '}{thread.lastText}</span>
                      {thread.awaitingReply && <span className="min-w-5 shrink-0 rounded-full bg-red-600 px-1.5 text-center text-xs font-semibold leading-5 text-white"><span className="sr-only">Belum dibalas: </span>{thread.waitingCount || 1}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more && !text && <button type="button" onClick={() => setPages((n) => n + 1)} className="justify-self-center rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm">Muat lebih banyak</button>}
    </section>
  );
}

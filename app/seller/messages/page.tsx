'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { useOrderChatThreads } from '@/lib/data/orderChat';

export default function SellerMessagesPage() {
  const { hasRole, loading } = useRole();
  const isStaff = hasRole('customer_support', 'operations');
  const [onlyAwaiting, setOnlyAwaiting] = useState(true);
  const [pages, setPages] = useState(1);

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isStaff) return <p className="text-neutral-700">Halaman ini khusus staf.</p>;
  return <Inbox onlyAwaiting={onlyAwaiting} pages={pages}
    onFilter={(value) => { setOnlyAwaiting(value); setPages(1); }} onMore={() => setPages((n) => n + 1)} />;
}

function Inbox({ onlyAwaiting, pages, onFilter, onMore }: {
  onlyAwaiting: boolean; pages: number; onFilter: (value: boolean) => void; onMore: () => void;
}) {
  const { threads, more, error } = useOrderChatThreads(onlyAwaiting, pages);
  const tabs: Array<[boolean, string]> = [[true, 'Perlu dibalas'], [false, 'Semua']];

  return (
    <section className="mx-auto grid max-w-3xl gap-3">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Pesan pembeli</h1>
        <p className="text-sm text-neutral-600">Pertanyaan pembeli per pesanan. Balas dari halaman pesanannya.</p>
        <Link href="/seller/messages/templates" className="text-sm text-accent underline">Kelola template balasan</Link>
      </div>
      <div role="group" aria-label="Saring pesan" className="flex gap-2">
        {tabs.map(([value, label]) => (
          <button key={label} type="button" aria-pressed={onlyAwaiting === value} onClick={() => onFilter(value)}
            className={`rounded-full border px-3 py-1 text-sm ${onlyAwaiting === value ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 text-neutral-800'}`}>
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !threads ? (
        <p role="status" className="text-neutral-500">Memuat pesan…</p>
      ) : threads.length === 0 ? (
        <p className="text-neutral-600">{onlyAwaiting ? 'Semua pesan sudah dibalas.' : 'Belum ada pesan dari pembeli.'}</p>
      ) : (
        <ul aria-label="Daftar percakapan" className="grid gap-2">
          {threads.map((thread) => (
            <li key={thread.id}>
              <Link href={`/seller/orders/${encodeURIComponent(thread.orderId)}`}
                className="grid gap-1 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-mono font-semibold text-neutral-900">{thread.orderId}</span>
                  <span className="text-xs text-neutral-500">
                    {thread.lastMessageAt?.toDate().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </span>
                <span className="text-neutral-700">
                  <span className="font-medium">{thread.lastSender === 'buyer' ? 'Pembeli' : 'Staf'}:</span> {thread.lastText}
                </span>
                {thread.awaitingReply && <span className="text-xs font-medium text-amber-800">Menunggu balasan</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {more && (
        <button type="button" onClick={onMore} className="justify-self-start rounded-md border border-neutral-300 px-3 py-1.5 text-sm">
          Muat lebih banyak
        </button>
      )}
    </section>
  );
}

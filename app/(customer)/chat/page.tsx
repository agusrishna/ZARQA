'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useBuyerChatThreads } from '@/lib/data/orderChat';
import { useUnreadChatNotices } from '@/lib/data/notifications';
import { clockLabel, dayLabel, isShopRoom } from '@/lib/chat/room';

/** Shopee-style chat list: one conversation per order and one with the shop, newest first. */
export default function ChatListPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { threads, error } = useBuyerChatThreads(user?.uid);
  const unread = useUnreadChatNotices(user?.uid);
  const [nowMs] = useState(() => Date.now());

  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat…</p>;
  if (!user) return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk melihat chat.</p>;

  return (
    <div className="min-h-full bg-white">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-neutral-200 bg-white px-4 py-3">
        <button type="button" aria-label="Kembali" onClick={() => router.back()} className="text-accent"><ArrowLeft size={22} aria-hidden /></button>
        <h1 className="flex-1 text-lg font-semibold text-neutral-900">Chat</h1>
        <Link href="/chat/toko" className="text-sm font-medium text-accent">Tanya toko</Link>
      </header>
      {error ? (
        <p role="alert" className="p-4 text-sm text-red-700">{error}</p>
      ) : !threads ? (
        <p role="status" className="p-4 text-sm text-neutral-500">Memuat chat…</p>
      ) : threads.length === 0 ? (
        <div className="space-y-2 p-8 text-center text-sm text-neutral-500">
          <p>Belum ada chat.</p>
          <p><Link href="/chat/toko" className="font-medium text-accent underline">Tanya toko</Link> soal produk, ukuran, atau stok.</p>
          <p>Untuk bertanya soal pesanan, buka <Link href="/orders" className="font-medium text-accent underline">Pesanan Saya</Link> lalu tekan Chat ZARQA.</p>
        </div>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {threads.map(thread => {
            const at = thread.lastMessageAt?.toMillis();
            const count = unread.filter(item => item.orderId === thread.orderId).length;
            return (
              <li key={thread.id}>
                <Link href={`/chat/${encodeURIComponent(thread.orderId)}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-base font-extrabold text-white">Z</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-neutral-900">ZARQA Official</span>
                      {at && <span className="shrink-0 text-xs text-neutral-500">{dayLabel(at, nowMs) === 'Hari ini' ? clockLabel(at) : dayLabel(at, nowMs)}</span>}
                    </span>
                    <span className="block truncate text-xs text-neutral-500">{isShopRoom(thread.orderId) ? 'Tanya toko' : `Pesanan ${thread.orderId}`}</span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${count ? 'font-medium text-neutral-900' : 'text-neutral-600'}`}>
                        {thread.lastSender === 'buyer' ? 'Kamu: ' : ''}{thread.lastText}
                      </span>
                      {count > 0 && <span className="shrink-0 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{count}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { NotificationSettings } from '@/components/customer/NotificationSettings';
import { NOTIFICATION_PAGE_SIZE, markNotificationRead, markNotificationsRead, useNotifications } from '@/lib/data/notifications';

export default function NotificationsPage() {
  const { user, loading } = useAuth();
  const { items, error } = useNotifications(user?.uid);
  const [actionError, setActionError] = useState('');

  if (loading) return <p className="p-6 text-center text-neutral-500">Memuat...</p>;
  if (!user) {
    return (
      <p className="p-6 text-center text-neutral-500">
        Silakan <Link className="underline" href="/login">masuk</Link> untuk melihat notifikasi.
      </p>
    );
  }
  const uid = user.uid;
  const unread = items?.filter((item) => !item.read) ?? [];

  async function markAll() {
    setActionError('');
    try {
      await markNotificationsRead(uid, unread.map((item) => item.id));
    } catch {
      setActionError('Notifikasi belum dapat ditandai. Coba lagi.');
    }
  }

  return (
    <section className="mx-auto grid max-w-3xl gap-3 p-4 pb-24">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold text-neutral-900">Notifikasi</h1>
        {unread.length > 0 && (
          <button type="button" onClick={markAll} className="text-sm font-medium text-accent underline">
            Tandai semua dibaca
          </button>
        )}
      </div>
      <NotificationSettings uid={uid} />
      {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      {error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !items ? (
        <p role="status" className="text-neutral-500">Memuat notifikasi…</p>
      ) : items.length === 0 ? (
        <p className="text-neutral-600">Belum ada notifikasi. Kabar pembayaran, pengiriman, dan retur akan muncul di sini.</p>
      ) : (
        <ul aria-label="Daftar notifikasi" className="grid gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.link}
                onClick={() => { if (!item.read) void markNotificationRead(uid, item.id).catch(() => undefined); }}
                className={`grid gap-1 rounded-lg border p-3 text-sm ${item.read ? 'border-neutral-200 bg-white' : 'border-accent/40 bg-accent/5'}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-neutral-900">
                    {!item.read && <span className="sr-only">Belum dibaca: </span>}
                    {item.title}
                  </span>
                  {item.createdAt && (
                    <span className="shrink-0 text-xs text-neutral-500">
                      {item.createdAt.toDate().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  )}
                </span>
                <span className="text-neutral-700">{item.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > 0 && <p className="text-xs text-neutral-500">{NOTIFICATION_PAGE_SIZE} notifikasi terbaru ditampilkan.</p>}
    </section>
  );
}

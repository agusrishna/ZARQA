'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bell, Boxes, MessageCircle, PackageCheck, RotateCcw, Truck } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { markStaffNoticesSeen, useStaffNotices, useStaffSeenAt, type StaffNoticeKind } from '@/lib/data/staffNotices';

const ICONS: Record<StaffNoticeKind, typeof Bell> = { order: PackageCheck, chat: MessageCircle, return: RotateCcw, shipping: Truck, stock: Boxes };
const KIND_LABEL: Record<StaffNoticeKind, string> = { order: 'Pesanan', chat: 'Pesan', return: 'Retur', shipping: 'Pengiriman', stock: 'Stok' };

export default function SellerNotificationsPage() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [pages, setPages] = useState(1);
  const { notices, more, error } = useStaffNotices(pages);
  const seenAt = useStaffSeenAt(uid);
  // What was new when the page opened stays marked while it is open.
  const [openedSeen, setOpenedSeen] = useState<number | null | undefined>(undefined);
  const [markError, setMarkError] = useState('');

  useEffect(() => {
    if (!uid || seenAt === undefined || openedSeen !== undefined) return;
    const previous = seenAt ? seenAt.toMillis() : null;
    // Remember the old mark first, then move it; the list keeps showing what was new.
    Promise.resolve().then(() => setOpenedSeen(previous))
      .then(() => markStaffNoticesSeen(uid))
      .catch(() => setMarkError('Status dibaca belum tersimpan.'));
  }, [uid, seenAt, openedSeen]);

  const isNew = (millis?: number) =>
    millis !== undefined && openedSeen !== undefined && (openedSeen === null || millis > openedSeen);

  return (
    <section className="mx-auto grid max-w-3xl gap-3">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Notifikasi</h1>
        <p className="text-sm text-neutral-600">Pesanan dibayar, pertanyaan pembeli, retur baru, dan masalah pengiriman. Disimpan 90 hari.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {markError && <p role="alert" className="text-sm text-red-700">{markError}</p>}
      {!notices && !error && <p role="status" className="text-sm text-neutral-500">Memuat notifikasi…</p>}
      {notices && notices.length === 0 && <p className="text-sm text-neutral-600">Belum ada notifikasi.</p>}
      {notices && notices.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {notices.map((notice) => {
            const Icon = ICONS[notice.kind] ?? Bell;
            const fresh = isNew(notice.createdAt?.toMillis());
            return (
              <li key={notice.id}>
                <Link href={notice.link.startsWith('/seller/') ? notice.link : '/seller/orders'}
                  className={`flex gap-3 p-3 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-neutral-900 ${fresh ? 'bg-emerald-50/60' : ''}`}>
                  <Icon size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-neutral-900">
                      {notice.title}
                      {fresh && <span className="rounded-full bg-accent px-2 text-[11px] text-white">Baru</span>}
                    </span>
                    <span className="break-words text-sm text-neutral-700">{notice.body}</span>
                    <span className="text-xs text-neutral-500">
                      {KIND_LABEL[notice.kind] ?? 'Info'}{notice.orderId ? <> · {notice.orderId}</> : null}
                      {notice.createdAt && <> · {notice.createdAt.toDate().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more && (
        <button type="button" onClick={() => setPages((n) => n + 1)}
          className="justify-self-center rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium">
          Muat lebih banyak
        </button>
      )}
    </section>
  );
}

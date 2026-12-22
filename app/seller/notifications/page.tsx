'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BadgePercent, Bell, Boxes, ChevronRight, MessageCircle, PackageCheck, RotateCcw, Truck, X } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import {
  STAFF_NOTICE_KINDS, UNREAD_CAP, markStaffNoticesSeen, useNoticeCategories, useStaffNotices, useStaffSeenAt, useStaffUnreadCount, type StaffNoticeKind,
} from '@/lib/data/staffNotices';
import { PushSwitch } from '@/components/PushSwitch';
import { EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

const ICONS: Record<StaffNoticeKind, typeof Bell> = { order: PackageCheck, chat: MessageCircle, return: RotateCcw, shipping: Truck, stock: Boxes, promo: BadgePercent };
const KIND_LABEL: Record<StaffNoticeKind, string> = { order: 'Pesanan', chat: 'Chat pembeli', return: 'Retur', shipping: 'Pengiriman', stock: 'Stok', promo: 'Promo' };
const EMPTY: Record<StaffNoticeKind, string> = {
  order: 'Belum ada pesanan dibayar', chat: 'Belum ada pertanyaan pembeli', return: 'Belum ada pengajuan retur', shipping: 'Belum ada masalah pengiriman', stock: 'Belum ada kabar stok', promo: 'Belum ada rancangan promo',
};

function Notifications() {
  const { user } = useAuth();
  const uid = user?.uid;
  const wanted = useSearchParams().get('jenis');
  const kind = STAFF_NOTICE_KINDS.find((k) => k === wanted);
  const [pages, setPages] = useState(1);
  const { notices, more, error } = useStaffNotices(pages, kind);
  const { data: categories } = useNoticeCategories(uid);
  const unread = useStaffUnreadCount(uid);
  const seenAt = useStaffSeenAt(uid);
  const [markError, setMarkError] = useState('');

  const isNew = (millis?: number) => millis !== undefined && seenAt !== undefined && (seenAt === null || millis > seenAt.toMillis());

  function markAll() {
    if (!uid) return;
    setMarkError('');
    markStaffNoticesSeen(uid).catch(() => setMarkError('Status dibaca belum tersimpan.'));
  }

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Notifikasi</h1>
      {!kind && uid && <PushSwitch uid={uid} audience="staff" />}
      {!kind && (
        <nav aria-label="Jenis notifikasi" className="-mx-3 bg-white lg:mx-0 lg:rounded-xl">
          {STAFF_NOTICE_KINDS.map((k) => {
            const Icon = ICONS[k];
            const row = categories?.find((c) => c.kind === k);
            return (
              <Link key={k} href={`/seller/notifications?jenis=${k}`} className="flex items-center gap-3 pl-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon size={20} aria-hidden="true" /></span>
                <span className="flex min-w-0 flex-1 items-center gap-2 border-b border-neutral-100 py-3 pr-4">
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-neutral-900">{KIND_LABEL[k]}</span>
                    <span className="block truncate text-xs text-neutral-600">{row ? row.latest ?? EMPTY[k] : 'Memuat…'}</span></span>
                  {row && row.unread > 0 && <span className="rounded-full bg-red-600 px-1.5 text-xs font-semibold leading-5 text-white">{row.unread > UNREAD_CAP ? `${UNREAD_CAP}+` : row.unread}<span className="sr-only"> baru</span></span>}
                  <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </nav>
      )}

      <div className="flex items-center justify-between gap-3 px-1">
        {kind ? <Link href="/seller/notifications" className="flex items-center gap-1.5 text-sm font-semibold text-neutral-900">{KIND_LABEL[kind]}<X size={15} aria-label="Hapus saringan" /></Link>
          : <h2 className="text-sm font-semibold text-neutral-900">Kabar terbaru</h2>}
        <button type="button" onClick={markAll} disabled={!unread} className="text-sm text-accent disabled:text-neutral-500">Baca semua{unread ? ` (${unread > UNREAD_CAP ? `${UNREAD_CAP}+` : unread})` : ''}</button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {markError && <ErrorNote>{markError}</ErrorNote>}
      {!notices && !error && <Loading>Memuat notifikasi…</Loading>}
      {notices?.length === 0 && <EmptyState title={kind ? EMPTY[kind] : 'Belum ada notifikasi'}>Notifikasi disimpan 90 hari.</EmptyState>}
      {notices && notices.length > 0 && (
        <ul className="-mx-3 bg-white lg:mx-0 lg:rounded-xl">
          {notices.map((notice) => {
            const Icon = ICONS[notice.kind] ?? Bell;
            const fresh = isNew(notice.createdAt?.toMillis());
            return (
              <li key={notice.id} className="border-b border-neutral-100 last:border-b-0">
                <Link href={notice.link.startsWith('/seller/') ? notice.link : '/seller/orders'} className={`flex gap-3 px-4 py-3 ${fresh ? 'bg-accent-soft' : ''}`}>
                  <Icon size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-sm font-medium text-neutral-900">{notice.title}{fresh && <span className="sr-only"> (baru)</span>}</span>
                    <span className="break-words text-sm text-neutral-700">{notice.body}</span>
                    <span className="text-xs text-neutral-600">
                      {notice.createdAt?.toDate().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}{notice.orderId && !notice.orderId.startsWith('shop-') ? ` · ${notice.orderId}` : ''}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more && <button type="button" onClick={() => setPages((n) => n + 1)} className="justify-self-center rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm">Muat lebih banyak</button>}
    </div>
  );
}

export default function SellerNotificationsPage() {
  return <Suspense fallback={<Loading />}><Notifications /></Suspense>;
}

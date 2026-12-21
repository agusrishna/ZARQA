'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Megaphone, PackageSearch, MessageCircle, ShoppingCart, Settings, Sparkles, type LucideIcon } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useCart } from '@/lib/data/cart';
import { markNotificationRead, markNotificationsRead, useNotifications, type BuyerNotification } from '@/lib/data/notifications';
import { UPDATE_TABS, isOrderNotice, noticeTime } from '@/lib/notifications/inbox';

const TAB_ICONS: Record<string, LucideIcon> = {
  top: Sparkles, promo: Megaphone, product: PackageSearch, chat: MessageCircle, cart: ShoppingCart,
};

/** First product photo of each order, for the order status cards. */
function useOrderThumbs(orderIds: string[]) {
  const key = [...new Set(orderIds)].sort().join(',');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    const ids = key ? key.split(',') : [];
    Promise.all(ids.map(async id => {
      try {
        const snap = await getDoc(doc(db, 'orders', id));
        const image = snap.get('items')?.[0]?.image;
        return [id, typeof image === 'string' ? image : ''] as const;
      } catch {
        return [id, ''] as const;
      }
    })).then(rows => { if (live) setThumbs(Object.fromEntries(rows)); });
    return () => { live = false; };
  }, [key]);
  return thumbs;
}

function NoticeCard({ item, uid, thumb }: { item: BuyerNotification; uid: string; thumb?: string }) {
  return (
    <Link
      href={item.link}
      onClick={() => { if (!item.read) void markNotificationRead(uid, item.id).catch(() => undefined); }}
      className={`flex gap-3 rounded-xl border p-3 ${item.read ? 'border-neutral-200 bg-white' : 'border-accent/30 bg-accent-soft'}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-neutral-900">
          {!item.read && <span className="sr-only">Belum dibaca: </span>}{item.title}
        </span>
        <span className="mt-0.5 block text-sm text-neutral-700">{item.body}</span>
        {item.createdAt && <span className="mt-1 block text-xs text-neutral-500">{noticeTime(item.createdAt.toDate())}</span>}
      </span>
      {thumb && (
        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-neutral-200 bg-white">
          <Image src={thumb} alt="" fill sizes="64px" className="object-cover" />
        </span>
      )}
    </Link>
  );
}

function UpdateRow({ item, uid, icon: Icon }: { item: BuyerNotification; uid: string; icon: LucideIcon }) {
  return (
    <Link
      href={item.link}
      onClick={() => { if (!item.read) void markNotificationRead(uid, item.id).catch(() => undefined); }}
      className={`flex gap-3 px-4 py-3 ${item.read ? 'bg-white' : 'bg-accent-soft'}`}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent"><Icon size={22} aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-neutral-900">{!item.read && <span className="sr-only">Belum dibaca: </span>}{item.title}</span>
        <span className="block text-sm text-neutral-700">{item.body}</span>
        {item.createdAt && <span className="mt-0.5 block text-xs text-neutral-500">{noticeTime(item.createdAt.toDate())}</span>}
      </span>
    </Link>
  );
}

/** Shopee-style inbox: order status cards on top, then updates by category. */
export default function NotificationsPage() {
  const { user, loading } = useAuth();
  const { itemCount } = useCart();
  const { items, error } = useNotifications(user?.uid);
  const [tab, setTab] = useState('top');
  const [allOrders, setAllOrders] = useState(false);
  const [actionError, setActionError] = useState('');

  const orderNotices = useMemo(() => items?.filter(item => isOrderNotice(item.kind)) ?? [], [items]);
  const updates = useMemo(() => items?.filter(item => !isOrderNotice(item.kind)) ?? [], [items]);
  const shownOrders = allOrders ? orderNotices : orderNotices.slice(0, 2);
  const thumbs = useOrderThumbs(shownOrders.map(item => item.orderId).filter(Boolean));

  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat...</p>;
  if (!user) {
    return (
      <p className="p-6 text-center text-neutral-500">
        Silakan <Link className="underline" href="/login">masuk</Link> untuk melihat notifikasi.
      </p>
    );
  }
  const uid = user.uid;
  const activeTab = UPDATE_TABS.find(item => item.id === tab) ?? UPDATE_TABS[0];
  const tabItems = updates.filter(item => (activeTab.kinds as string[]).includes(item.kind));
  const unreadOrders = orderNotices.filter(item => !item.read).length;
  const unreadUpdates = updates.filter(item => !item.read);

  async function markUpdatesRead() {
    setActionError('');
    try {
      await markNotificationsRead(uid, unreadUpdates.map(item => item.id));
    } catch {
      setActionError('Notifikasi belum dapat ditandai. Coba lagi.');
    }
  }

  return (
    <div className="mx-auto min-h-full max-w-3xl bg-neutral-100 pb-6">
      <header className="flex items-center justify-between bg-white px-4 py-3">
        <Link href="/profile/settings" aria-label="Pengaturan notifikasi" className="text-neutral-600"><Settings size={22} aria-hidden /></Link>
        <h1 className="text-lg font-semibold text-neutral-900">Notifikasi</h1>
        <Link href="/cart" aria-label="Keranjang" className="relative text-accent">
          <ShoppingCart size={24} aria-hidden />
          {itemCount > 0 && (
            <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {itemCount > 99 ? '99+' : itemCount}
            </span>
          )}
        </Link>
      </header>

      {error ? (
        <p role="alert" className="p-4 text-sm text-red-700">{error}</p>
      ) : !items ? (
        <p role="status" className="p-4 text-neutral-500">Memuat notifikasi…</p>
      ) : (
        <>
          <section aria-label="Status Pesanan" className="mt-2 space-y-2 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-neutral-900">
                {allOrders && <button type="button" aria-label="Kembali" onClick={() => setAllOrders(false)}><ChevronLeft size={20} aria-hidden /></button>}
                Status Pesanan
                {unreadOrders > 0 && <span className="rounded-full bg-red-600 px-2 text-xs font-bold text-white">{unreadOrders}</span>}
              </h2>
              {!allOrders && orderNotices.length > 2 && (
                <button type="button" onClick={() => setAllOrders(true)} className="flex items-center text-sm text-neutral-500">
                  Lihat Semua <ChevronRight size={16} aria-hidden />
                </button>
              )}
            </div>
            {orderNotices.length === 0 ? (
              <p className="text-sm text-neutral-500">Kabar pembayaran, pengiriman, dan retur pesananmu akan muncul di sini.</p>
            ) : (
              shownOrders.map(item => <NoticeCard key={item.id} item={item} uid={uid} thumb={thumbs[item.orderId]} />)
            )}
          </section>

          {!allOrders && (
            <section aria-label="Update Terbaru" className="mt-2 bg-white">
              <div className="flex items-center justify-between px-4 pt-4">
                <h2 className="text-base font-semibold text-neutral-900">Update Terbaru</h2>
                {unreadUpdates.length > 0 && (
                  <button type="button" onClick={markUpdatesRead} className="text-sm text-neutral-600">Tandai Sudah Dibaca</button>
                )}
              </div>
              {actionError && <p role="alert" className="px-4 text-sm text-red-700">{actionError}</p>}
              <div role="tablist" aria-label="Kategori update" className="mt-3 flex overflow-x-auto border-b border-neutral-200">
                {UPDATE_TABS.map(option => {
                  const Icon = TAB_ICONS[option.id];
                  const unread = updates.filter(item => !item.read && (option.kinds as string[]).includes(item.kind)).length;
                  const selected = option.id === activeTab.id;
                  return (
                    <button key={option.id} type="button" role="tab" aria-selected={selected} onClick={() => setTab(option.id)}
                      className={`flex min-w-[76px] flex-1 flex-col items-center gap-1 px-2 pb-2 text-xs ${selected ? 'border-b-2 border-accent text-accent' : 'text-neutral-600'}`}>
                      <span className="relative">
                        <Icon size={22} aria-hidden />
                        {unread > 0 && <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-red-600" aria-label={`${unread} belum dibaca`} />}
                      </span>
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {tabItems.length === 0 ? (
                <p className="p-4 text-sm text-neutral-500">Belum ada update di kategori ini.</p>
              ) : (
                <div role="tabpanel" className="divide-y divide-neutral-100">
                  {tabItems.map(item => <UpdateRow key={item.id} item={item} uid={uid} icon={TAB_ICONS[UPDATE_TABS.find(t => t.id !== 'top' && (t.kinds as string[]).includes(item.kind))?.id ?? 'top']} />)}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

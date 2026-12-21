'use client';

import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const NOTIFICATION_PAGE_SIZE = 30;
// The badge stops counting here; it shows "9+" beyond.
const UNREAD_BADGE_LIMIT = 10;

export interface BuyerNotification {
  id: string;
  orderId: string;
  kind: 'payment' | 'shipping' | 'return' | 'chat' | 'cart' | 'promo' | 'product';
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt?: Timestamp;
}

function inbox(uid: string) {
  return collection(db, 'users', uid, 'notifications');
}

// Unread count for the header badge, capped so it never reads more than ten notices.
export function useUnreadNotificationCount(uid: string | undefined) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(inbox(uid), where('read', '==', false), limit(UNREAD_BADGE_LIMIT)),
      (snapshot) => setCount(snapshot.size),
      () => setCount(0),
    );
  }, [uid]);
  return uid ? count : 0;
}

export function useNotifications(uid: string | undefined) {
  const [state, setState] = useState<{ items?: BuyerNotification[]; error?: string }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(inbox(uid), orderBy('createdAt', 'desc'), limit(NOTIFICATION_PAGE_SIZE)),
      (snapshot) => setState({ items: snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BuyerNotification, 'id'>) })) }),
      () => setState({ error: 'Notifikasi belum dapat dimuat.' }),
    );
  }, [uid]);
  return state;
}

export function markNotificationRead(uid: string, id: string) {
  return updateDoc(doc(inbox(uid), id), { read: true });
}

export async function markNotificationsRead(uid: string, ids: string[]) {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids) batch.update(doc(inbox(uid), id), { read: true });
  await batch.commit();
}

export function unreadBadge(count: number) {
  return count >= UNREAD_BADGE_LIMIT ? '9+' : String(count);
}

export const NOTICE_KIND_OPTIONS: Array<{ kind: BuyerNotification['kind']; label: string; hint: string }> = [
  { kind: 'payment', label: 'Pembayaran', hint: 'Pembayaran diterima atau dibatalkan' },
  { kind: 'shipping', label: 'Pengiriman', hint: 'Paket dijemput, dalam perjalanan, dan tiba' },
  { kind: 'return', label: 'Retur', hint: 'Keputusan pengajuan retur' },
  { kind: 'chat', label: 'Pesan', hint: 'Balasan tim ZARQA untuk pertanyaan Anda' },
  { kind: 'product', label: 'Stok dan harga', hint: 'Ukuran yang Anda tunggu tersedia lagi, atau favorit turun harga' },
  { kind: 'cart', label: 'Pengingat keranjang', hint: 'Satu pengingat bila barang di keranjang belum dipesan setelah sehari' },
];

function preferencesDoc(uid: string) {
  return doc(db, 'users', uid, 'preferences', 'notifications');
}

// Kinds the buyer turned off; undefined while loading.
export function useMutedNoticeKinds(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; muted?: string[]; error?: string }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      preferencesDoc(uid),
      (snapshot) => {
        const muted = snapshot.get('muted');
        setState({ uid, muted: Array.isArray(muted) ? muted.filter((kind) => typeof kind === 'string') : [] });
      },
      () => setState({ uid, error: 'Pengaturan notifikasi belum dapat dimuat.' }),
    );
  }, [uid]);
  return state.uid === uid ? state : {};
}

function promotionsDoc(uid: string) {
  return doc(db, 'users', uid, 'preferences', 'promotions');
}

// Whether the buyer agreed to receive owner broadcasts; undefined while loading.
export function usePromotionsOptIn(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; optedIn?: boolean }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(promotionsDoc(uid), (snapshot) => setState({ uid, optedIn: snapshot.get('zarqaPromotions') === true }),
      () => setState({ uid, optedIn: false }));
  }, [uid]);
  return state.uid === uid ? state.optedIn : undefined;
}

// updatedAt records when the buyer gave or withdrew consent.
export function savePromotionsOptIn(uid: string, optedIn: boolean) {
  return setDoc(promotionsDoc(uid), { zarqaPromotions: optedIn, updatedAt: serverTimestamp() });
}

export function saveMutedNoticeKinds(uid: string, muted: string[]) {
  return setDoc(preferencesDoc(uid), { muted, updatedAt: serverTimestamp() });
}

// Unread "Balasan dari ZARQA" notices: the chat icon's badge and each conversation's dot.
export function useUnreadChatNotices(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; items: Array<{ id: string; orderId: string }> }>({ items: [] });
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(inbox(uid), where('kind', '==', 'chat'), where('read', '==', false), limit(50)),
      (snapshot) => setState({ uid, items: snapshot.docs.map((d) => ({ id: d.id, orderId: String(d.get('orderId') ?? '') })) }),
      () => setState({ uid, items: [] }),
    );
  }, [uid]);
  return state.uid === uid ? state.items : [];
}

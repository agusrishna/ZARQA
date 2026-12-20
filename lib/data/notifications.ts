'use client';

import { useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const NOTIFICATION_PAGE_SIZE = 30;
// The badge stops counting here; it shows "9+" beyond.
const UNREAD_BADGE_LIMIT = 10;

export interface BuyerNotification {
  id: string;
  orderId: string;
  kind: 'payment' | 'shipping' | 'return' | 'chat';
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

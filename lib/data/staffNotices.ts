'use client';

import { useEffect, useState } from 'react';
import {
  collection, doc, getCountFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where,
  type Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export const STAFF_NOTICES_PAGE = 25;
export const UNREAD_CAP = 99;

export type StaffNoticeKind = 'order' | 'chat' | 'return' | 'shipping' | 'stock';

export interface StaffNotice {
  id: string;
  // Order notices carry orderId; stock notices carry productId.
  orderId?: string;
  productId?: string;
  kind: StaffNoticeKind;
  title: string;
  body: string;
  link: string;
  createdAt?: Timestamp;
}

const noticesRef = collection(db, 'zarqa_staff_notices');
const seenRef = (uid: string) => doc(db, 'users', uid, 'preferences', 'staff_inbox');

// Each staff member's "seen up to" time; undefined while loading, null when never opened.
export function useStaffSeenAt(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; seenAt?: Timestamp | null }>({});
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(seenRef(uid),
      (snapshot) => setState({ uid, seenAt: (snapshot.data()?.seenAt as Timestamp | undefined) ?? null }),
      () => setState({ uid, seenAt: null }));
  }, [uid]);
  return state.uid === uid ? state.seenAt : undefined;
}

export function markStaffNoticesSeen(uid: string) {
  return setDoc(seenRef(uid), { seenAt: serverTimestamp() });
}

// Newest notices first, a page at a time.
export function useStaffNotices(pageCount: number) {
  const [state, setState] = useState<{ key?: number; notices?: StaffNotice[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    const size = pageCount * STAFF_NOTICES_PAGE;
    return onSnapshot(query(noticesRef, orderBy('createdAt', 'desc'), limit(size + 1)), (snapshot) => {
      const docs = snapshot.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<StaffNotice, 'id'>) }));
      setState({ key: pageCount, notices: docs.slice(0, size), more: docs.length > size });
    }, () => setState({ key: pageCount, error: 'Notifikasi belum dapat dimuat.' }));
  }, [pageCount]);
  return state.key === pageCount ? state : {};
}

// Notices newer than the staff member's last visit. Recounted when the newest notice changes.
export function useStaffUnreadCount(uid: string | undefined) {
  const seenAt = useStaffSeenAt(uid);
  const [latest, setLatest] = useState<string | null>(null);
  const [count, setCount] = useState<{ key?: string; value?: number }>({});

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(query(noticesRef, orderBy('createdAt', 'desc'), limit(1)),
      (snapshot) => setLatest(snapshot.docs[0]?.id ?? ''), () => setLatest(''));
  }, [uid]);

  const key = `${uid}:${seenAt?.toMillis() ?? 'none'}:${latest}`;
  useEffect(() => {
    if (!uid || seenAt === undefined || latest === null) return;
    let active = true;
    const q = seenAt ? query(noticesRef, where('createdAt', '>', seenAt), limit(UNREAD_CAP + 1)) : query(noticesRef, limit(UNREAD_CAP + 1));
    getCountFromServer(q)
      .then((snapshot) => { if (active) setCount({ key, value: snapshot.data().count }); })
      .catch(() => { if (active) setCount({ key, value: 0 }); });
    return () => { active = false; };
  }, [uid, seenAt, latest, key]);

  return count.key === key ? count.value ?? 0 : 0;
}

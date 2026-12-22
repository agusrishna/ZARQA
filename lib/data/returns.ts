'use client';

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '@/lib/firebase/client';
import { cleanReturnSettings, RETURN_DEFAULTS, type ReturnSettings } from '@/lib/returns/settings';

export function useReturnSettings() {
  const [settings, setSettings] = useState<ReturnSettings | null>(null);
  useEffect(() => onSnapshot(doc(db, 'zarqa_settings', 'returns'),
    (snap) => setSettings(cleanReturnSettings(snap.data())), () => setSettings(RETURN_DEFAULTS)), []);
  return settings;
}

/** Stores the evidence first, so a request never points at a missing file. */
export async function uploadReturnPhoto(uid: string, orderId: string, photo: Blob) {
  const path = `return_photos/${uid}/${orderId}/${doc(collection(db, 'return_requests')).id}.jpg`;
  await uploadBytes(ref(storage, path), photo, { contentType: 'image/jpeg', cacheControl: 'private, max-age=86400' });
  return path;
}

export interface RefundAccount { bank: string; number: string; name: string }
const accountRef = (orderId: string) => doc(db, 'orders', orderId, 'refund_account', 'account');

export const saveRefundAccount = (orderId: string, account: RefundAccount) =>
  setDoc(accountRef(orderId), { ...account, updatedAt: serverTimestamp() });

/** undefined while loading, null when the buyer has not filled it in. */
export function useRefundAccount(orderId: string, enabled: boolean) {
  const [state, setState] = useState<{ id?: string; account?: RefundAccount | null }>({});
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(accountRef(orderId),
      (snap) => setState({ id: orderId, account: (snap.data() as RefundAccount | undefined) ?? null }),
      () => setState({ id: orderId, account: null }));
  }, [orderId, enabled]);
  return enabled && state.id === orderId ? state.account : undefined;
}

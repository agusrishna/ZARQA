'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { UserProfile } from '@/lib/types/stats';

export type Address = UserProfile['addresses'][number];

const EMPTY_ADDRESSES: Address[] = [];

export function useAddresses() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [snapshot, setSnapshot] = useState<{ uid: string; addresses: Address[] } | null>(null);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'users', uid), (snap) => {
      const data = snap.data() as UserProfile | undefined;
      setSnapshot({ uid, addresses: data?.addresses ?? EMPTY_ADDRESSES });
    });
    return unsub;
  }, [uid]);

  const current = snapshot?.uid === uid ? snapshot : null;
  const addresses = current?.addresses ?? EMPTY_ADDRESSES;
  const loading = uid !== null && current === null;

  async function save(next: Address[]) {
    if (!uid) return;
    const ref = doc(db, 'users', uid);
    if ((await getDoc(ref)).exists()) return updateDoc(ref, { addresses: next, updatedAt: Date.now() });
    // Sign-in is shared with other apps in the project, so an account can arrive without a shop profile.
    await setDoc(ref, { uid, email: user?.email ?? '', displayName: user?.displayName ?? '', addresses: next, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }

  async function upsert(address: Address) {
    const exists = addresses.some((a) => a.id === address.id);
    let next = exists ? addresses.map((a) => (a.id === address.id ? address : a)) : [...addresses, address];
    if (address.isDefault) next = next.map((a) => ({ ...a, isDefault: a.id === address.id }));
    await save(next);
  }

  async function remove(id: string) {
    await save(addresses.filter((a) => a.id !== id));
  }

  async function setDefault(id: string) {
    await save(addresses.map((a) => ({ ...a, isDefault: a.id === id })));
  }

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  return { addresses, loading, upsert, remove, setDefault, defaultAddress };
}

'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { UserProfile } from '@/lib/types/stats';

export type Address = UserProfile['addresses'][number];

const EMPTY_ADDRESSES: Address[] = [];

export function useAddresses() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [rawAddresses, setRawAddresses] = useState<Address[]>([]);
  const [rawLoading, setRawLoading] = useState(true);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'users', uid), (snap) => {
      const data = snap.data() as UserProfile | undefined;
      setRawAddresses(data?.addresses ?? []);
      setRawLoading(false);
    });
    return unsub;
  }, [uid]);

  const addresses = uid ? rawAddresses : EMPTY_ADDRESSES;
  const loading = uid ? rawLoading : false;

  async function save(next: Address[]) {
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), { addresses: next, updatedAt: Date.now() });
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

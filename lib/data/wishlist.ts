'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';

const EMPTY_IDS: string[] = [];

export function useIsWishlisted(productId: string) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [rawWishlisted, setRawWishlisted] = useState(false);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'users', uid, 'wishlist', productId), (snap) => {
      setRawWishlisted(snap.exists());
    });
    return unsub;
  }, [uid, productId]);

  const wishlisted = uid ? rawWishlisted : false;

  async function toggle() {
    if (!uid) return;
    const ref = doc(db, 'users', uid, 'wishlist', productId);
    if (wishlisted) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, { productId, createdAt: Date.now() });
    }
  }

  return { wishlisted, toggle, signedIn: !!uid };
}

export function useWishlistIds() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [rawIds, setRawIds] = useState<string[]>([]);
  const [rawLoading, setRawLoading] = useState(true);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(collection(db, 'users', uid, 'wishlist'), (snap) => {
      setRawIds(snap.docs.map((d) => d.id));
      setRawLoading(false);
    });
    return unsub;
  }, [uid]);

  return { ids: uid ? rawIds : EMPTY_IDS, loading: uid ? rawLoading : false };
}

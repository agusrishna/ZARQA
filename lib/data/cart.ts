'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { Cart, CartItem } from '@/lib/types/cart';

async function writeItems(uid: string, items: CartItem[]) {
  await setDoc(doc(db, 'carts', uid), { items, updatedAt: Date.now() } satisfies Cart);
}

const EMPTY_ITEMS: CartItem[] = [];

export function useCart() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const [rawItems, setRawItems] = useState<CartItem[]>([]);
  const [rawLoading, setRawLoading] = useState(true);

  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'carts', uid), (snap) => {
      const data = snap.data() as Cart | undefined;
      setRawItems(data?.items ?? []);
      setRawLoading(false);
    });
    return unsub;
  }, [uid]);

  const items = uid ? rawItems : EMPTY_ITEMS;
  const loading = uid ? rawLoading : false;

  const addItem = useCallback(
    async (item: Omit<CartItem, 'selected'>) => {
      if (!uid) return;
      const existing = items.find((i) => i.productId === item.productId && i.sku === item.sku);
      const next = existing
        ? items.map((i) =>
            i.productId === item.productId && i.sku === item.sku
              ? { ...i, quantity: i.quantity + item.quantity }
              : i
          )
        : [...items, { ...item, selected: true }];
      await writeItems(uid, next);
    },
    [uid, items]
  );

  const updateQty = useCallback(
    async (sku: string, quantity: number) => {
      if (!uid) return;
      const next = items.map((i) => (i.sku === sku ? { ...i, quantity: Math.max(1, quantity) } : i));
      await writeItems(uid, next);
    },
    [uid, items]
  );

  const removeItem = useCallback(
    async (sku: string) => {
      if (!uid) return;
      await writeItems(uid, items.filter((i) => i.sku !== sku));
    },
    [uid, items]
  );

  const removeItems = useCallback(
    async (skus: string[]) => {
      if (!uid) return;
      await writeItems(uid, items.filter((i) => !skus.includes(i.sku)));
    },
    [uid, items]
  );

  const toggleSelected = useCallback(
    async (sku: string) => {
      if (!uid) return;
      const next = items.map((i) => (i.sku === sku ? { ...i, selected: !i.selected } : i));
      await writeItems(uid, next);
    },
    [uid, items]
  );

  const toggleSelectAll = useCallback(
    async (selected: boolean) => {
      if (!uid) return;
      await writeItems(uid, items.map((i) => ({ ...i, selected })));
    },
    [uid, items]
  );

  const selectedItems = useMemo(() => items.filter((i) => i.selected), [items]);
  const selectedSubtotal = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
    [selectedItems]
  );
  const itemCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);

  return {
    items,
    selectedItems,
    selectedSubtotal,
    itemCount,
    loading,
    addItem,
    updateQty,
    removeItem,
    removeItems,
    toggleSelected,
    toggleSelectAll,
  };
}

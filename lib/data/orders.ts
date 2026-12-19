'use client';

import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

export const SELLER_ORDER_PAGE_SIZE = 25;

export function useSellerOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageStarts, setPageStarts] = useState<Array<QueryDocumentSnapshot | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const pageStart = pageStarts[pageIndex];

  useEffect(() => {
    const base = collection(db, 'orders');
    const q = pageStart
      ? query(base, orderBy('createdAt', 'desc'), startAfter(pageStart), limit(SELLER_ORDER_PAGE_SIZE + 1))
      : query(base, orderBy('createdAt', 'desc'), limit(SELLER_ORDER_PAGE_SIZE + 1));
    return onSnapshot(q, (snap) => {
      const visible = snap.docs.slice(0, SELLER_ORDER_PAGE_SIZE);
      setOrders(visible.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
      setLastVisible(visible.at(-1) ?? null);
      setHasNext(snap.docs.length > SELLER_ORDER_PAGE_SIZE);
      setError('');
      setLoading(false);
    }, () => {
      setError('Pesanan belum dapat dimuat. Coba lagi.');
      setOrders([]);
      setLastVisible(null);
      setHasNext(false);
      setLoading(false);
    });
  }, [pageStart, refresh]);

  function goToPage(index: number, start?: QueryDocumentSnapshot) {
    if (start) setPageStarts((previous) => [...previous.slice(0, index), start]);
    setOrders([]);
    setLastVisible(null);
    setHasNext(false);
    setLoading(true);
    setError('');
    setPageIndex(index);
  }

  return {
    orders, loading, error, pageIndex, hasNext,
    nextPage: () => { if (hasNext && lastVisible) goToPage(pageIndex + 1, lastVisible); },
    previousPage: () => { if (pageIndex > 0) goToPage(pageIndex - 1); },
    reload: () => { setLoading(true); setError(''); setRefresh((value) => value + 1); },
  };
}

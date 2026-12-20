'use client';

import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';
import { orderQueueKey, type OrderQueueFilter } from '@/lib/seller/orderFilters';

export const SELLER_ORDER_PAGE_SIZE = 25;

export function filterConstraint(filter: OrderQueueFilter): QueryConstraint[] {
  const constraints: QueryConstraint[] = [];
  if (filter.payment !== 'all') constraints.push(where('payment.status', '==', filter.payment));
  if (filter.shipping !== 'all') constraints.push(where('shipping.status', '==', filter.shipping));
  return constraints;
}

export function useSellerOrders(filter: OrderQueueFilter) {
  const filterKey = orderQueueKey(filter);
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
    const constraints = [...filterConstraint(filter), orderBy('createdAt', 'desc')];
    const q = pageStart
      ? query(base, ...constraints, startAfter(pageStart), limit(SELLER_ORDER_PAGE_SIZE + 1))
      : query(base, ...constraints, limit(SELLER_ORDER_PAGE_SIZE + 1));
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
    // filterKey stands for filter, whose object identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, pageStart, refresh]);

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

'use client';

import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

export const SELLER_ORDER_PAGE_SIZE = 25;
export const SELLER_ORDER_FILTERS = [
  { value: 'all', label: 'Semua pesanan' },
  { value: 'payment_pending', label: 'Menunggu pembayaran' },
  { value: 'payment_paid', label: 'Pembayaran lunas' },
  { value: 'shipping_pending', label: 'Pengiriman belum dimulai' },
  { value: 'shipping_ready', label: 'Menunggu kurir' },
  { value: 'shipping_in_transit', label: 'Dalam perjalanan' },
  { value: 'shipping_delivered', label: 'Terkirim' },
] as const;

export type SellerOrderFilter = (typeof SELLER_ORDER_FILTERS)[number]['value'];

function filterConstraint(filter: SellerOrderFilter): QueryConstraint[] {
  switch (filter) {
    case 'payment_pending': return [where('payment.status', '==', 'pending')];
    case 'payment_paid': return [where('payment.status', '==', 'paid')];
    case 'shipping_pending': return [where('shipping.status', '==', 'pending')];
    case 'shipping_ready': return [where('shipping.status', '==', 'ready_to_ship')];
    case 'shipping_in_transit': return [where('shipping.status', '==', 'in_transit')];
    case 'shipping_delivered': return [where('shipping.status', '==', 'delivered')];
    default: return [];
  }
}

export function useSellerOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageStarts, setPageStarts] = useState<Array<QueryDocumentSnapshot | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setCurrentFilter] = useState<SellerOrderFilter>('all');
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
  }, [filter, pageStart, refresh]);

  function setFilter(next: SellerOrderFilter) {
    if (next === filter) return;
    setOrders([]);
    setLastVisible(null);
    setHasNext(false);
    setLoading(true);
    setError('');
    setPageStarts([null]);
    setPageIndex(0);
    setCurrentFilter(next);
  }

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
    orders, loading, error, filter, setFilter, pageIndex, hasNext,
    nextPage: () => { if (hasNext && lastVisible) goToPage(pageIndex + 1, lastVisible); },
    previousPage: () => { if (pageIndex > 0) goToPage(pageIndex - 1); },
    reload: () => { setLoading(true); setError(''); setRefresh((value) => value + 1); },
  };
}

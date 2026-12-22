'use client';

import { useEffect, useState } from 'react';
import {
  Timestamp, collection, getDocs, limit, orderBy, query, startAfter, where,
  type QueryConstraint, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { periodBounds, type FinancePeriod } from '@/lib/seller/financePeriod';
import type { Order } from '@/lib/types/order';

export const FINANCE_ORDER_PAGE_SIZE = 25;

// Orders count once, on the Jakarta day their payment was confirmed.
function paidBetween(start: Date, end: Date): QueryConstraint[] {
  return [where('payment.paid_at', '>=', Timestamp.fromDate(start)), where('payment.paid_at', '<', Timestamp.fromDate(end))];
}

// The orders behind the totals, newest payment first, for tracing a figure.
export function usePaidOrders(period: FinancePeriod, enabled: boolean) {
  const key = `${period.from}:${period.to}`;
  const [pages, setPages] = useState<{ key?: string; orders: Order[]; cursor?: QueryDocumentSnapshot; done: boolean; error?: string }>(
    { orders: [], done: false },
  );
  const [loading, setLoading] = useState(false);

  async function load(reset: boolean) {
    const { start, end } = periodBounds(period);
    const after = reset ? undefined : pages.cursor;
    setLoading(true);
    try {
      const snapshot = await getDocs(query(
        collection(db, 'orders'), ...paidBetween(start, end), orderBy('payment.paid_at', 'desc'),
        ...(after ? [startAfter(after)] : []), limit(FINANCE_ORDER_PAGE_SIZE + 1),
      ));
      const visible = snapshot.docs.slice(0, FINANCE_ORDER_PAGE_SIZE);
      const orders = visible.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
      setPages((current) => ({
        key,
        orders: reset ? orders : [...current.orders, ...orders],
        cursor: visible.at(-1),
        done: snapshot.docs.length <= FINANCE_ORDER_PAGE_SIZE,
      }));
    } catch {
      setPages((current) => ({ ...current, key, error: 'Daftar pesanan belum dapat dimuat.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (enabled) void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  const current = pages.key === key ? pages : { orders: [], done: false };
  return { ...current, loading, loadMore: () => load(false) };
}

const EXPORT_PAGE_SIZE = 500;

export class ExportTooLargeError extends Error {}

// Every paid order in the period, oldest payment first, for the CSV export.
export async function fetchPaidOrdersForExport(period: FinancePeriod, maxOrders: number): Promise<Order[]> {
  const { start, end } = periodBounds(period);
  const orders: Order[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  for (;;) {
    const snapshot = await getDocs(query(
      collection(db, 'orders'), ...paidBetween(start, end), orderBy('payment.paid_at', 'asc'),
      ...(cursor ? [startAfter(cursor)] : []), limit(EXPORT_PAGE_SIZE),
    ));
    orders.push(...snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
    if (orders.length > maxOrders) throw new ExportTooLargeError();
    if (snapshot.docs.length < EXPORT_PAGE_SIZE) return orders;
    cursor = snapshot.docs.at(-1);
  }
}

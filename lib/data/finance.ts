'use client';

import { useEffect, useState } from 'react';
import {
  Timestamp, collection, count, getAggregateFromServer, getDocs, limit, orderBy, query, startAfter, sum, where,
  type QueryConstraint, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { MAX_DAILY_ROWS, periodBounds, periodDayList, periodDays, type FinancePeriod } from '@/lib/seller/financePeriod';
import type { Order } from '@/lib/types/order';

export const FINANCE_ORDER_PAGE_SIZE = 25;

export interface FinanceTotals {
  orders: number;
  subtotal: number;
  shipping: number;
  discount: number;
  bundleDiscount: number;
  pointsDiscount: number;
  total: number;
}

export interface FinanceSummary {
  paid: FinanceTotals;
  // Paid, then cancelled: money ZARQA still owes back through a manual refund.
  cancelledAfterPayment: FinanceTotals;
  daily?: Array<{ day: string; orders: number; total: number }>;
}

// Orders count once, on the Jakarta day their payment was confirmed.
function paidBetween(start: Date, end: Date): QueryConstraint[] {
  return [where('payment.paid_at', '>=', Timestamp.fromDate(start)), where('payment.paid_at', '<', Timestamp.fromDate(end))];
}

// Aggregations bill one read per 1,000 index entries and download no orders.
async function totals(constraints: QueryConstraint[]): Promise<FinanceTotals> {
  const orders = query(collection(db, 'orders'), ...constraints);
  // A request holds at most five aggregations, so bundle and points savings use a second one.
  const [snapshot, bundles] = await Promise.all([
    getAggregateFromServer(orders, {
      orders: count(),
      subtotal: sum('financials.subtotal'),
      shipping: sum('financials.shipping_fee'),
      discount: sum('financials.discount'),
      total: sum('financials.total'),
    }),
    getAggregateFromServer(orders, {
      bundleDiscount: sum('financials.bundle_discount'),
      pointsDiscount: sum('financials.points_discount'),
    }),
  ]);
  const data = snapshot.data();
  return {
    orders: data.orders, subtotal: data.subtotal ?? 0, shipping: data.shipping ?? 0,
    discount: data.discount ?? 0, bundleDiscount: bundles.data().bundleDiscount ?? 0,
    pointsDiscount: bundles.data().pointsDiscount ?? 0, total: data.total ?? 0,
  };
}

export function useFinanceSummary(period: FinancePeriod, enabled: boolean) {
  const key = `${period.from}:${period.to}`;
  const [state, setState] = useState<{ key?: string; summary?: FinanceSummary; error?: string }>({});

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const { start, end } = periodBounds(period);
    const days = periodDays(period) <= MAX_DAILY_ROWS ? periodDayList(period) : [];
    Promise.all([
      totals(paidBetween(start, end)),
      totals([where('status', '==', 'cancelled'), ...paidBetween(start, end)]),
      Promise.all(days.map(async (day) => {
        const bounds = periodBounds({ from: day, to: day });
        const snapshot = await getAggregateFromServer(
          query(collection(db, 'orders'), ...paidBetween(bounds.start, bounds.end)),
          { orders: count(), total: sum('financials.total') },
        );
        return { day, orders: snapshot.data().orders, total: snapshot.data().total ?? 0 };
      })),
    ])
      .then(([paid, cancelledAfterPayment, daily]) => {
        if (active) setState({ key, summary: { paid, cancelledAfterPayment, daily: days.length ? daily : undefined } });
      })
      .catch(() => {
        if (active) setState({ key, error: 'Ringkasan keuangan belum dapat dimuat.' });
      });
    return () => { active = false; };
    // key stands for period, whose object identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  return state.key === key ? state : {};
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

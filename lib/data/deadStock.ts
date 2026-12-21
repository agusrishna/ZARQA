'use client';

import { useEffect, useState } from 'react';
import { Timestamp, collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { SaleOrder, StockProduct } from '@/lib/seller/deadStock';

export const MAX_SALE_ORDERS = 3000;
const MAX_PRODUCTS = 500;
const HISTORY_DAYS = 90;

function seconds(value: unknown) {
  if (value instanceof Timestamp) return value.seconds;
  if (typeof value === 'number') return value > 1e12 ? Math.floor(value / 1000) : value;
  return undefined;
}

// Active products plus paid orders of the last 90 days (owner and finance can read orders).
export function useDeadStockInputs(enabled: boolean) {
  const [state, setState] = useState<{ products?: StockProduct[]; orders?: SaleOrder[]; truncated?: boolean; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const since = Timestamp.fromMillis(Date.now() - HISTORY_DAYS * 86400_000);
    Promise.all([
      getDocs(query(collection(db, 'products'), where('isActive', '==', true), limit(MAX_PRODUCTS))),
      getDocs(query(collection(db, 'orders'), where('payment.paid_at', '>=', since), limit(MAX_SALE_ORDERS))),
    ]).then(([productSnap, orderSnap]) => {
      if (!live) return;
      setState({
        products: productSnap.docs.map((d) => ({
          id: d.id, name: String(d.data().name ?? ''), price: Number(d.data().price ?? 0),
          createdAtSeconds: seconds(d.data().createdAt),
          variants: Array.isArray(d.data().variants) ? d.data().variants.map((v: { stock?: number }) => ({ stock: Number(v.stock ?? 0) })) : [],
        })),
        orders: orderSnap.docs.map((d) => ({
          status: String(d.data().status ?? ''),
          paidAtSeconds: seconds(d.data().payment?.paid_at),
          items: Array.isArray(d.data().items) ? d.data().items.map((i: { productId?: string; quantity?: number }) => ({ productId: String(i.productId ?? ''), quantity: Number(i.quantity ?? 0) })) : [],
        })),
        truncated: orderSnap.size >= MAX_SALE_ORDERS,
      });
    }).catch(() => live && setState({ error: 'Data stok dan penjualan belum dapat dimuat.' }));
    return () => { live = false; };
  }, [enabled]);
  return state;
}

// HPP for the listed products only (owner-only reads).
export function useCosts(ids: string[], enabled: boolean) {
  const key = ids.join(',');
  const [costs, setCosts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    Promise.all(key.split(',').map((id) => getDoc(doc(db, 'products', id, 'costs', 'current'))
      .then((snap) => [id, Number(snap.data()?.base_hpp ?? 0)] as const).catch(() => [id, 0] as const)))
      .then((pairs) => live && setCosts(Object.fromEntries(pairs)));
    return () => { live = false; };
  }, [key, enabled]);
  return costs;
}

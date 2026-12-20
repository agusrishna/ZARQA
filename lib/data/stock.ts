'use client';

import { useEffect, useState } from 'react';
import { Timestamp, collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { StockEntry, StockReason } from '@/lib/seller/stockHistory';

export const HISTORY_SHOWN = 30;
export const ALERTS_SHOWN = 8;

export function useStockHistory(productId: string) {
  const [state, setState] = useState<{ key?: string; entries?: StockEntry[]; error?: string }>({});
  useEffect(() => {
    return onSnapshot(
      query(collection(db, 'products', productId, 'stock_history'), orderBy('createdAt', 'desc'), limit(HISTORY_SHOWN)),
      (snap) => setState({
        key: productId,
        entries: snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return {
            id: d.id,
            sku: String(data.sku ?? ''), size: String(data.size ?? ''), color: String(data.color ?? ''),
            stockBefore: Number(data.stockBefore ?? 0), stockAfter: Number(data.stockAfter ?? 0),
            reservedBefore: Number(data.reservedBefore ?? 0), reservedAfter: Number(data.reservedAfter ?? 0),
            reason: String(data.reason ?? 'system') as StockReason,
            actorUid: typeof data.actorUid === 'string' ? data.actorUid : null,
            createdMs: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : undefined,
          };
        }),
      }),
      () => setState({ key: productId, error: 'Riwayat stok belum dapat dimuat.' }),
    );
  }, [productId]);
  return state.key === productId ? state : {};
}

export interface StockAlert {
  productId: string;
  name: string;
  lowest: number;
  variants: { sku: string; size: string; color: string; available: number }[];
}

export function useStockAlerts() {
  const [state, setState] = useState<{ alerts?: StockAlert[]; error?: string }>({});
  useEffect(() => onSnapshot(
    query(collection(db, 'zarqa_stock_alerts'), orderBy('lowest', 'asc'), limit(ALERTS_SHOWN)),
    (snap) => setState({
      alerts: snap.docs.map((d) => {
        const data = d.data();
        return {
          productId: d.id, name: String(data.name ?? ''), lowest: Number(data.lowest ?? 0),
          variants: Array.isArray(data.variants) ? data.variants : [],
        };
      }),
    }),
    () => setState({ error: 'Peringatan stok belum dapat dimuat.' }),
  ), []);
  return state;
}

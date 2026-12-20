'use client';

import { useEffect, useState } from 'react';
import { collection, collectionGroup, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { CountRecord, SuggestProduct } from '@/lib/seller/stockCount';

export const COUNTS_PAGE = 50;

// Latest stock counts across products; pages grows by COUNTS_PAGE.
export function useStockCounts(pages: number) {
  const [state, setState] = useState<{ records?: CountRecord[]; more?: boolean; error?: string }>({});
  useEffect(() => {
    if (pages <= 0) return; // not allowed or roles still loading
    let live = true;
    const size = pages * COUNTS_PAGE;
    getDocs(query(collectionGroup(db, 'stock_counts'), orderBy('createdAt', 'desc'), limit(size + 1)))
      .then((snap) => {
        if (!live) return;
        const records = snap.docs.slice(0, size).map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId ?? d.ref.parent.parent?.id ?? ''),
            productName: String(data.productName ?? ''),
            createdAtSeconds: data.createdAt?.seconds,
            actorUid: String(data.actorUid ?? ''),
            note: String(data.note ?? ''),
            counted: Number(data.counted ?? 0),
            lines: Array.isArray(data.lines) ? data.lines : [],
          };
        });
        setState({ records, more: snap.size > size });
      })
      .catch(() => live && setState({ error: 'Riwayat stock opname belum dapat dimuat.' }));
    return () => { live = false; };
  }, [pages]);
  return state;
}

// Active products with what the suggestion needs. Products are public, so no extra Rules.
export function useCountSuggestionInputs(enabled: boolean) {
  const [state, setState] = useState<{ products?: SuggestProduct[]; error?: string }>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getDocs(query(collection(db, 'products'), where('isActive', '==', true), limit(500)))
      .then((snap) => live && setState({
        products: snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            soldCount: Number(data.soldCount ?? 0),
            lastCountSeconds: data.lastStockCount?.at?.seconds,
            variants: Array.isArray(data.variants)
              ? data.variants.map((x: { stock?: number; reserved?: number }) => ({ stock: Number(x.stock ?? 0), reserved: Number(x.reserved ?? 0) }))
              : [],
          };
        }),
      }))
      .catch(() => live && setState({ error: 'Saran produk belum dapat dimuat.' }));
    return () => { live = false; };
  }, [enabled]);
  return state;
}

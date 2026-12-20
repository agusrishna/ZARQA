'use client';

import { useEffect, useState } from 'react';
import { collectionGroup, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { CountRecord } from '@/lib/seller/stockCount';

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

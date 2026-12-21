'use client';

import { useEffect, useState } from 'react';
import { collection, getCountFromServer, query, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export interface OrderCounts { unpaid: number; preparing: number; shipped: number }

// Same filters as the order list tabs, so a badge always matches its tab.
const FILTERS: Record<keyof OrderCounts, QueryConstraint[]> = {
  unpaid: [where('payment.status', '==', 'pending')],
  preparing: [where('status', 'in', ['paid', 'processing'])],
  shipped: [where('status', '==', 'shipped')],
};

/** How many of the buyer's orders sit in each Shopee-style status tab. */
export function useOrderCounts(uid: string | undefined) {
  const [state, setState] = useState<{ uid?: string; counts?: OrderCounts }>({});
  useEffect(() => {
    if (!uid) return;
    let live = true;
    const keys = Object.keys(FILTERS) as Array<keyof OrderCounts>;
    Promise.all(keys.map(key => getCountFromServer(query(collection(db, 'orders'), where('userId', '==', uid), ...FILTERS[key]))))
      .then(results => {
        if (!live) return;
        const counts = Object.fromEntries(keys.map((key, i) => [key, results[i].data().count])) as unknown as OrderCounts;
        setState({ uid, counts });
      })
      // A badge is a hint: without it the tabs still work.
      .catch(() => { if (live) setState({ uid, counts: { unpaid: 0, preparing: 0, shipped: 0 } }); });
    return () => { live = false; };
  }, [uid]);
  return state.uid === uid ? state.counts : undefined;
}

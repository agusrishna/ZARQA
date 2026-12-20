'use client';

import { useEffect, useState } from 'react';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { filterConstraint } from '@/lib/data/orders';
import { DASHBOARD_ORDER_QUEUES } from '@/lib/seller/dashboardQueues';
import { activeReturnStatuses } from '@/lib/types/returns';

// undefined while loading, null when the count could not be read.
export type QueueCount = number | null | undefined;

// One count aggregation per card: Firestore bills one read per 1,000 index
// entries counted, and no order documents are downloaded.
export function useDashboardQueueCounts(ordersEnabled: boolean, returnsEnabled: boolean) {
  const [counts, setCounts] = useState<Record<string, QueueCount>>({});

  useEffect(() => {
    if (!ordersEnabled && !returnsEnabled) return;
    let active = true;
    const orders = collection(db, 'orders');
    const requests: Array<[string, Promise<number>]> = [
      ...(ordersEnabled ? DASHBOARD_ORDER_QUEUES.map(({ id, filter }) => [
        id,
        getCountFromServer(query(orders, ...filterConstraint(filter))).then((r) => r.data().count),
      ] as [string, Promise<number>]) : []),
      ...(returnsEnabled ? [[
        'returns',
        getCountFromServer(
          query(collection(db, 'return_requests'), where('status', 'in', [...activeReturnStatuses])),
        ).then((r) => r.data().count),
      ] as [string, Promise<number>]] : []),
    ];
    for (const [id, request] of requests) {
      request
        .then((count) => { if (active) setCounts((current) => ({ ...current, [id]: count })); })
        .catch(() => { if (active) setCounts((current) => ({ ...current, [id]: null })); });
    }
    return () => { active = false; };
  }, [ordersEnabled, returnsEnabled]);

  return counts;
}

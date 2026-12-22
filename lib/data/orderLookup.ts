'use client';

import { useQueries } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

// Orders by id, for lists whose own documents only store the order id.
// null means missing or not readable; undefined means still loading.
export function useOrdersById(ids: string[]): Record<string, Order | null | undefined> {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['order-lookup', id],
      staleTime: 60_000,
      queryFn: async () => {
        const snapshot = await getDoc(doc(db, 'orders', id));
        return snapshot.exists() ? ({ id: snapshot.id, ...(snapshot.data() as Omit<Order, 'id'>) }) : null;
      },
    })),
  });
  return Object.fromEntries(ids.map((id, index) => [id, results[index].isError ? null : results[index].data]));
}

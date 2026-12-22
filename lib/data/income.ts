'use client';

import { useQuery } from '@tanstack/react-query';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

export const OPEN_INCOME_LIMIT = 500;

// Paid orders the buyer has not completed yet, newest first.
export function useOpenIncome(enabled: boolean) {
  return useQuery({
    queryKey: ['open-income'],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const snapshot = await getDocs(query(collection(db, 'orders'), where('status', 'in', ['paid', 'processing', 'shipped']), orderBy('createdAt', 'desc'), limit(OPEN_INCOME_LIMIT + 1)));
      return {
        orders: snapshot.docs.slice(0, OPEN_INCOME_LIMIT).map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })),
        more: snapshot.size > OPEN_INCOME_LIMIT,
      };
    },
  });
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { Timestamp, collection, getCountFromServer, query, where, type Query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { tabConstraints } from '@/lib/data/orders';
import { PROCESS_WITHIN_SECONDS, orderTabClauses } from '@/lib/seller/orderTabs';
import { activeReturnStatuses } from '@/lib/types/returns';

export interface ShopCounts { toShip: number; late: number; refund: number; failed: number; returns: number; chats: number }

// Work waiting in the shop. A count the role may not read, or that failed, is null.
export function useShopCounts() {
  const { hasRole, roles, loading } = useRole();
  const canOrders = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance');
  const canReturns = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'returns_manager');
  const canChat = hasRole('operations', 'customer_support');
  return useQuery({
    queryKey: ['shop-counts', roles.join()],
    enabled: !loading,
    refetchInterval: 60_000,
    queryFn: async () => {
      const orders = collection(db, 'orders');
      const tab = (id: string, sub?: string) => query(orders, ...tabConstraints(orderTabClauses({ tab: id, sub })));
      const count = (allowed: boolean, q: () => Query) => (allowed
        ? getCountFromServer(q()).then((r) => r.data().count, () => null) : Promise.resolve(null));
      const lateBefore = Timestamp.fromMillis(Date.now() - PROCESS_WITHIN_SECONDS * 1000);
      const [toShip, late, refund, failed, returns, chats] = await Promise.all([
        count(canOrders, () => tab('to_ship')),
        count(canOrders, () => query(orders, where('status', '==', 'paid'), where('payment.paid_at', '<', lateBefore))),
        count(canOrders, () => tab('cancelled', 'refund')),
        count(canOrders, () => tab('failed')),
        count(canReturns, () => query(collection(db, 'return_requests'), where('status', 'in', [...activeReturnStatuses]))),
        count(canChat, () => query(collection(db, 'order_chats'), where('awaitingReply', '==', true))),
      ]);
      return { toShip, late, refund, failed, returns, chats } satisfies Record<keyof ShopCounts, number | null>;
    },
  });
}

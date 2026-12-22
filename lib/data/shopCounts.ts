'use client';

import { useQuery } from '@tanstack/react-query';
import { Timestamp, collection, getCountFromServer, getDocs, limit, query, where, type Query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { tabConstraints } from '@/lib/data/orders';
import { PROCESS_WITHIN_SECONDS, orderTabClauses } from '@/lib/seller/orderTabs';
import { needsPreparationReview } from '@/lib/seller/orderAttention';
import { isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';
import { activeReturnStatuses } from '@/lib/types/returns';

// COD orders and pre-orders waiting to ship, read to see which are still within their own period.
const WAITING_READ = 200;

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
      // Paid over a day ago, less the pre-orders whose longer period has not passed.
      const lateOrders = async () => {
        const all = await count(canOrders, () => query(orders, where('status', '==', 'paid'), where('payment.paid_at', '<', lateBefore)));
        if (all === null) return all;
        const now = Date.now() / 1000;
        // COD orders have no payment time, so they are counted from their own.
        const cod = await getDocs(query(orders, where('status', '==', 'paid'), where('payment.status', '==', 'cod'), limit(WAITING_READ)))
          .then((snap) => snap.docs.filter((d) => needsPreparationReview(d.data() as Order, now)).length, () => null);
        if (cod === null || !all) return cod;
        return getDocs(query(orders, where('status', '==', 'paid'), where('preorder', '==', true), limit(WAITING_READ))).then((snap) => {
          const waiting = snap.docs.map((d) => d.data() as Order)
            .filter((order) => !isCod(order) && needsPreparationReview({ ...order, preorder_days: undefined }, now) && !needsPreparationReview(order, now));
          return Math.max(0, all - waiting.length) + cod;
        }, () => null);
      };
      const [toShip, late, refund, failed, returns, chats] = await Promise.all([
        count(canOrders, () => tab('to_ship')),
        lateOrders(),
        count(canOrders, () => tab('cancelled', 'refund')),
        count(canOrders, () => tab('failed')),
        count(canReturns, () => query(collection(db, 'return_requests'), where('status', 'in', [...activeReturnStatuses]))),
        count(canChat, () => query(collection(db, 'order_chats'), where('awaitingReply', '==', true))),
      ]);
      return { toShip, late, refund, failed, returns, chats } satisfies Record<keyof ShopCounts, number | null>;
    },
  });
}

import { toEpochSeconds } from '@/lib/firestoreTime';
import { acceptedAt, canShip } from '@/lib/payment/cod';
import { shipWithinSeconds } from '@/lib/product/preorder';
import type { Order } from '@/lib/types/order';

export function needsPreparationReview(
  order: Pick<Order, 'status' | 'payment' | 'shipping' | 'preorder_days'>,
  nowSeconds: number,
): boolean {
  const paidAt = toEpochSeconds(acceptedAt(order));
  return canShip(order)
    && order.shipping.status === 'pending'
    && order.status === 'paid'
    && !order.shipping.pickup_state
    && !order.shipping.biteship_order_id
    && paidAt !== undefined
    && nowSeconds - paidAt >= shipWithinSeconds(order);
}

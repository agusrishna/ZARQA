import { toEpochSeconds } from '@/lib/firestoreTime';
import { shipWithinSeconds } from '@/lib/product/preorder';
import type { Order } from '@/lib/types/order';

export function needsPreparationReview(
  order: Pick<Order, 'status' | 'payment' | 'shipping' | 'preorder_days'>,
  nowSeconds: number,
): boolean {
  const paidAt = toEpochSeconds(order.payment.paid_at);
  return order.payment.status === 'paid'
    && order.shipping.status === 'pending'
    && order.status === 'paid'
    && !order.shipping.pickup_state
    && !order.shipping.biteship_order_id
    && paidAt !== undefined
    && nowSeconds - paidAt >= shipWithinSeconds(order);
}

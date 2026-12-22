import { toEpochSeconds } from '@/lib/firestoreTime';
import type { Order } from '@/lib/types/order';

const PREPARATION_REVIEW_SECONDS = 24 * 60 * 60;

export function needsPreparationReview(
  order: Pick<Order, 'status' | 'payment' | 'shipping'>,
  nowSeconds: number,
): boolean {
  const paidAt = toEpochSeconds(order.payment.paid_at);
  return order.payment.status === 'paid'
    && order.shipping.status === 'pending'
    && order.status === 'paid'
    && !order.shipping.pickup_state
    && !order.shipping.biteship_order_id
    && paidAt !== undefined
    && nowSeconds - paidAt >= PREPARATION_REVIEW_SECONDS;
}

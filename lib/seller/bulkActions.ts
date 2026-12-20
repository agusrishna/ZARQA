import type { Order } from '@/lib/types/order';

// Client-side selection hints. The server rechecks current order and provider state.
export function canRequestPickup(order: Order): boolean {
  return order.payment.status === 'paid'
    && order.status === 'paid'
    && order.shipping.status === 'pending'
    && !order.shipping.biteship_order_id
    && !['requesting', 'review', 'booked'].includes(order.shipping.pickup_state ?? '');
}

export function canPrintLabel(order: Order): boolean {
  const shipping = order.shipping;
  return order.payment.status === 'paid'
    && order.status !== 'cancelled'
    && ['ready_to_ship', 'picked_up', 'in_transit', 'delivered'].includes(shipping.status)
    && shipping.provider_status !== 'return_in_transit'
    && /^[A-Za-z0-9_-]{1,128}$/.test(shipping.biteship_order_id ?? '')
    && Boolean(shipping.waybill_number?.trim());
}

import type { Order } from '@/lib/types/order';

// Mirrors REASONS and refund_amount in functions/services/returns_service.py. The server decides.
export const RETURN_REASONS = [
  { id: 'damaged', label: 'Barang rusak atau cacat', fault: true, photo: true, refundOnly: false },
  { id: 'wrong_item', label: 'Barang tidak sesuai pesanan', fault: true, photo: true, refundOnly: false },
  { id: 'incomplete', label: 'Barang kurang', fault: true, photo: true, refundOnly: true },
  { id: 'not_received', label: 'Paket tidak saya terima', fault: true, photo: false, refundOnly: true },
  { id: 'size', label: 'Ukuran tidak pas', fault: false, photo: false, refundOnly: false },
  { id: 'changed_mind', label: 'Berubah pikiran', fault: false, photo: false, refundOnly: false },
] as const;
export type ReturnReason = typeof RETURN_REASONS[number]['id'];
export const MAX_RETURN_PHOTOS = 5;

export const returnReason = (id: string | undefined) => RETURN_REASONS.find((reason) => reason.id === id);

export interface ReturnItem { index: number; quantity: number }

export function refundEstimate(order: Pick<Order, 'items' | 'financials'>, items: ReturnItem[], reasonCode: string | undefined) {
  const chosen = new Map(items.map((item) => [item.index, item.quantity]));
  const goods = order.items.reduce((sum, item) => sum + item.price_at_purchase * item.quantity, 0);
  const picked = order.items.reduce((sum, item, index) => sum + item.price_at_purchase * (chosen.get(index) ?? 0), 0);
  if (goods <= 0 || picked <= 0) return 0;
  const { total, shipping_fee, shipping_discount, cod_fee } = order.financials;
  const shipping = shipping_fee - (shipping_discount ?? 0) + (cod_fee ?? 0);
  const amount = Math.floor(((total - shipping) * picked) / goods) + (picked === goods && returnReason(reasonCode)?.fault ? shipping : 0);
  return Math.max(0, Math.min(amount, total));
}

export const APPEAL_DAYS = 3; // APPEAL_DAYS in returns_service.py.

/** Last second a return can be requested, or undefined when the arrival time is unknown. */
export function returnDeadline(order: Pick<Order, 'shipping'>, days: number) {
  const { delivered_at, history } = order.shipping;
  const at = delivered_at ?? (Array.isArray(history) ? history.findLast((entry) => entry?.status === 'delivered')?.at : undefined);
  return typeof at === 'number' ? at + days * 86_400 : undefined;
}

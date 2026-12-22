import { canShip, isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';

// Kept in step with shipping_label in rust/src/app/orders.rs.
const PROVIDER_LABELS: Record<string, string> = {
  on_hold: 'Pengiriman tertunda',
  courier_not_found: 'Kurir belum tersedia',
  return_in_transit: 'Paket dalam perjalanan kembali ke pengirim',
  returned: 'Paket kembali ke pengirim',
  rejected: 'Pengiriman tidak dapat dilanjutkan',
  disposed: 'Pengiriman tidak dapat dilanjutkan',
  dropping_off: 'Kurir sedang mengantar paket',
  reship: 'Pengiriman ulang disiapkan',
  waybill_changed: 'Nomor resi diganti kurir',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Menunggu persiapan',
  ready_to_ship: 'Siap dikirim',
  picked_up: 'Diambil kurir',
  in_transit: 'Dalam perjalanan',
  delivered: 'Paket tiba',
  cancelled: 'Pengiriman dibatalkan',
};

// Provider states where the package will not arrive as planned without help.
const PROBLEM_STATES = new Set(['on_hold', 'courier_not_found', 'return_in_transit', 'returned', 'rejected', 'disposed', 'cancelled']);

type ShippingState = { status?: string; provider_status?: string; followup?: { action: string } };

export function shippingLabel(shipping: ShippingState) {
  return (
    PROVIDER_LABELS[shipping.provider_status ?? ''] ??
    STATUS_LABELS[shipping.status ?? ''] ??
    'Status pengiriman belum tersedia'
  );
}

export function shippingNeedsAttention(shipping: ShippingState) {
  if (shipping.followup?.action === 'refund') return false;
  return PROBLEM_STATES.has(shipping.provider_status ?? '');
}

// The courier replaced the number of a parcel it has not collected, so an older label is wrong.
export function waybillReplaced(shipping: Pick<Order['shipping'], 'status' | 'history'>) {
  if (shipping.status !== 'ready_to_ship' || !Array.isArray(shipping.history)) return false;
  const states = shipping.history.map((entry) => entry?.provider_status);
  return states.lastIndexOf('waybill_changed') > states.lastIndexOf('reship');
}

// Kept in step with RESHIPPABLE and REFUNDABLE in functions/services/shipment_followup.py.
const RESHIPPABLE = new Set(['returned', 'rejected', 'cancelled', 'courier_not_found']);

function followupOpen(order: Pick<Order, 'status' | 'payment' | 'shipping'>) {
  return canShip(order) && order.status !== 'completed'
    && (order.shipping.status === 'cancelled' || order.shipping.provider_status === 'courier_not_found');
}

export function canReshipShipment(order: Pick<Order, 'status' | 'payment' | 'shipping'>) {
  return followupOpen(order) && RESHIPPABLE.has(order.shipping.provider_status ?? '');
}

export function canRefundShipment(order: Pick<Order, 'status' | 'payment' | 'shipping'>) {
  return canReshipShipment(order) || (followupOpen(order) && order.shipping.provider_status === 'disposed');
}

// Mirrors ready_for_stock in functions/services/parcel_return.py.
export function canDecideParcelStock(order: Pick<Order, 'status' | 'payment' | 'shipping'>) {
  return order.status === 'cancelled' && order.payment.status === (isCod(order) ? 'failed' : 'paid')
    && order.shipping.followup?.action === 'refund' && RESHIPPABLE.has(order.shipping.provider_status ?? '')
    && !order.shipping.parcel_stock;
}

export function shippingHistory(order: Pick<Order, 'shipping'>) {
  const history = order.shipping.history;
  if (!Array.isArray(history)) return [];
  return history
    .filter((entry) => typeof entry?.at === 'number')
    .map((entry) => ({ at: entry.at, label: shippingLabel(entry) }))
    .reverse();
}

export function formatShippingTime(seconds: number) {
  return new Date(seconds * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

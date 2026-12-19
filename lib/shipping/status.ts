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
const PROBLEM_STATES = new Set(['on_hold', 'courier_not_found', 'return_in_transit', 'returned', 'rejected', 'disposed']);

type ShippingState = { status?: string; provider_status?: string };

export function shippingLabel(shipping: ShippingState) {
  return (
    PROVIDER_LABELS[shipping.provider_status ?? ''] ??
    STATUS_LABELS[shipping.status ?? ''] ??
    'Status pengiriman belum tersedia'
  );
}

export function shippingNeedsAttention(shipping: ShippingState) {
  return PROBLEM_STATES.has(shipping.provider_status ?? '');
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

import type { PaymentStatus, ShippingStatus } from '@/lib/types/order';

// Seller order queue filters. Payment and shipping combine into one Firestore
// query, backed by the payment.status + shipping.status + createdAt index.
export const PAYMENT_FILTERS: ReadonlyArray<{ value: PaymentStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Semua pembayaran' },
  { value: 'pending', label: 'Menunggu pembayaran' },
  { value: 'cod', label: 'COD, belum diterima' },
  { value: 'paid', label: 'Lunas' },
  { value: 'expired', label: 'Kedaluwarsa' },
  { value: 'failed', label: 'Gagal atau dibatalkan' },
  { value: 'refunded', label: 'Dikembalikan' },
];

export const SHIPPING_FILTERS: ReadonlyArray<{ value: ShippingStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Semua pengiriman' },
  { value: 'pending', label: 'Belum dimulai' },
  { value: 'ready_to_ship', label: 'Menunggu kurir' },
  { value: 'picked_up', label: 'Sudah dijemput' },
  { value: 'in_transit', label: 'Dalam perjalanan' },
  { value: 'delivered', label: 'Terkirim' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

export type PaymentFilter = (typeof PAYMENT_FILTERS)[number]['value'];
export type ShippingFilter = (typeof SHIPPING_FILTERS)[number]['value'];
export interface OrderQueueFilter {
  payment: PaymentFilter;
  shipping: ShippingFilter;
}

export const ALL_ORDERS: OrderQueueFilter = { payment: 'all', shipping: 'all' };

// Links written before the two filters existed, e.g. from the dashboard.
const LEGACY_QUEUES: Record<string, OrderQueueFilter> = {
  payment_pending: { payment: 'pending', shipping: 'all' },
  payment_paid: { payment: 'paid', shipping: 'all' },
  shipping_pending: { payment: 'all', shipping: 'pending' },
  shipping_ready: { payment: 'all', shipping: 'ready_to_ship' },
  shipping_in_transit: { payment: 'all', shipping: 'in_transit' },
  shipping_delivered: { payment: 'all', shipping: 'delivered' },
};

function pick<T extends string>(options: ReadonlyArray<{ value: T }>, value: unknown): T | undefined {
  return options.find((option) => option.value === value)?.value;
}

export function parseOrderQueue(params: { get(name: string): string | null }): OrderQueueFilter {
  const payment = pick(PAYMENT_FILTERS, params.get('payment'));
  const shipping = pick(SHIPPING_FILTERS, params.get('shipping'));
  if (payment || shipping) return { payment: payment ?? 'all', shipping: shipping ?? 'all' };
  return LEGACY_QUEUES[params.get('queue') ?? ''] ?? ALL_ORDERS;
}

export function orderQueueKey(filter: OrderQueueFilter) {
  return `${filter.payment}:${filter.shipping}`;
}

export function sameOrderQueue(a: OrderQueueFilter, b: OrderQueueFilter) {
  return a.payment === b.payment && a.shipping === b.shipping;
}

// Writes the filter into the URL so refresh, back and shared links reopen it.
export function withOrderQueue(url: URL, filter: OrderQueueFilter) {
  const next = new URL(url);
  next.searchParams.delete('queue');
  for (const [key, value] of [['payment', filter.payment], ['shipping', filter.shipping]] as const) {
    if (value === 'all') next.searchParams.delete(key);
    else next.searchParams.set(key, value);
  }
  return next;
}

export function describeOrderQueue(filter: OrderQueueFilter) {
  if (sameOrderQueue(filter, ALL_ORDERS)) return 'Semua pesanan';
  const parts = [];
  if (filter.payment !== 'all') parts.push(PAYMENT_FILTERS.find((o) => o.value === filter.payment)?.label);
  if (filter.shipping !== 'all') parts.push(SHIPPING_FILTERS.find((o) => o.value === filter.shipping)?.label);
  return parts.join(' · ');
}

// Saved views live in this browser only; they hold no order data.
export const SAVED_VIEWS_KEY = 'zarqa.seller.orderViews';
export const MAX_SAVED_VIEWS = 8;
export const MAX_VIEW_NAME = 40;

export interface SavedOrderView extends OrderQueueFilter {
  name: string;
}

export function parseSavedViews(raw: string | null): SavedOrderView[] {
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const views: SavedOrderView[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    const { name, payment, shipping } = item as Record<string, unknown>;
    const validPayment = pick(PAYMENT_FILTERS, payment);
    const validShipping = pick(SHIPPING_FILTERS, shipping);
    if (typeof name !== 'string' || !name.trim() || !validPayment || !validShipping) continue;
    views.push({ name: name.trim().slice(0, MAX_VIEW_NAME), payment: validPayment, shipping: validShipping });
    if (views.length === MAX_SAVED_VIEWS) break;
  }
  return views;
}

// Adds or replaces a view by name (case-insensitive); the newest comes first.
export function saveView(views: SavedOrderView[], name: string, filter: OrderQueueFilter): SavedOrderView[] {
  const clean = name.trim().slice(0, MAX_VIEW_NAME);
  if (!clean) throw new Error('Beri nama tampilan terlebih dahulu.');
  const others = views.filter((view) => view.name.toLowerCase() !== clean.toLowerCase());
  if (others.length >= MAX_SAVED_VIEWS) throw new Error(`Maksimal ${MAX_SAVED_VIEWS} tampilan. Hapus salah satu dulu.`);
  return [{ name: clean, payment: filter.payment, shipping: filter.shipping }, ...others];
}

export function removeView(views: SavedOrderView[], name: string) {
  return views.filter((view) => view.name !== name);
}

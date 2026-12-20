import { withOrderQueue, type OrderQueueFilter } from '@/lib/seller/orderFilters';

// Dashboard work queues. Each card links to exactly the list its count describes.
export const DASHBOARD_ORDER_QUEUES: ReadonlyArray<{
  id: string;
  title: string;
  hint: string;
  filter: OrderQueueFilter;
}> = [
  { id: 'awaiting_payment', title: 'Menunggu pembayaran', hint: 'Pesanan yang belum lunas.',
    filter: { payment: 'pending', shipping: 'all' } },
  { id: 'to_pack', title: 'Perlu dikemas', hint: 'Sudah lunas, pengiriman belum dimulai.',
    filter: { payment: 'paid', shipping: 'pending' } },
  { id: 'awaiting_courier', title: 'Menunggu kurir', hint: 'Kiriman siap dijemput.',
    filter: { payment: 'all', shipping: 'ready_to_ship' } },
];

export function orderQueueHref(filter: OrderQueueFilter) {
  const url = withOrderQueue(new URL('http://local/seller/orders'), filter);
  return `${url.pathname}${url.search}`;
}

export function queueCountLabel(count: number | null | undefined, unit = 'pesanan') {
  if (count === undefined) return 'Menghitung…';
  if (count === null) return 'Jumlah belum dapat dimuat';
  return `${count.toLocaleString('id-ID')} ${unit}`;
}

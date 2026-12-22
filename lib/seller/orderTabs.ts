import { toEpochSeconds } from '@/lib/firestoreTime';
import { acceptedAt, isCod } from '@/lib/payment/cod';
import { preorderDays, shipWithinSeconds } from '@/lib/product/preorder';
import { pickupRefusal } from '@/lib/shipping/pickupRefusal';
import { shippingLabel, waybillReplaced } from '@/lib/shipping/status';
import type { Order } from '@/lib/types/order';

// Status tabs of the seller order list. Each clause is one Firestore equality,
// backed by a composite index that ends in createdAt (see firestore.indexes.json).
export interface OrderClause { field: 'status' | 'refund.status' | 'shipping.provider_status'; values: string[] }
export interface OrderSubTab { id: string; label: string; clauses: OrderClause[] }
export interface OrderTab extends OrderSubTab { subs?: OrderSubTab[] }

const status = (...values: string[]): OrderClause => ({ field: 'status', values });
const provider = (...values: string[]): OrderClause => ({ field: 'shipping.provider_status', values });

// The same provider states that shippingNeedsAttention reports.
const FAILED = ['on_hold', 'courier_not_found', 'return_in_transit', 'returned', 'rejected', 'disposed', 'cancelled'];

export const ORDER_TABS: OrderTab[] = [
  { id: 'unpaid', label: 'Belum Bayar', clauses: [status('awaiting_payment')] },
  {
    id: 'to_ship', label: 'Perlu Dikirim', clauses: [status('paid', 'processing')],
    subs: [
      { id: 'to_process', label: 'Perlu diproses', clauses: [status('paid')] },
      { id: 'processed', label: 'Sudah diproses', clauses: [status('processing')] },
    ],
  },
  { id: 'shipping', label: 'Dikirim', clauses: [status('shipped')] },
  { id: 'completed', label: 'Selesai', clauses: [status('completed')] },
  {
    id: 'cancelled', label: 'Pembatalan', clauses: [status('cancelled')],
    subs: [{ id: 'refund', label: 'Dana perlu dikembalikan', clauses: [{ field: 'refund.status', values: ['manual', 'queued'] }] }],
  },
  {
    id: 'failed', label: 'Gagal Kirim', clauses: [provider(...FAILED)],
    subs: [
      { id: 'returning', label: 'Menuju penjual', clauses: [provider('return_in_transit')] },
      { id: 'returned', label: 'Sampai di penjual', clauses: [provider('returned')] },
      { id: 'stuck', label: 'Tertunda atau batal', clauses: [provider('on_hold', 'courier_not_found', 'rejected', 'disposed', 'cancelled')] },
    ],
  },
  { id: 'all', label: 'Semua', clauses: [] },
];

export type OrderSort = 'newest' | 'oldest';
export interface OrderTabState { tab: string; sub?: string; sort: OrderSort }

export function parseOrderTab(params: { get(name: string): string | null }): OrderTabState {
  const tab = ORDER_TABS.find((t) => t.id === params.get('tab')) ?? ORDER_TABS[1];
  const sub = tab.subs?.find((s) => s.id === params.get('sub'));
  return { tab: tab.id, sub: sub?.id, sort: params.get('sort') === 'oldest' ? 'oldest' : 'newest' };
}

export function orderTabHref({ tab, sub, sort }: { tab: string; sub?: string; sort?: OrderSort }) {
  const params = new URLSearchParams({ tab });
  if (sub) params.set('sub', sub);
  if (sort === 'oldest') params.set('sort', sort);
  return `/seller/orders?${params}`;
}

export function orderTabClauses({ tab, sub }: Pick<OrderTabState, 'tab' | 'sub'>): OrderClause[] {
  const found = ORDER_TABS.find((t) => t.id === tab);
  return found?.subs?.find((s) => s.id === sub)?.clauses ?? found?.clauses ?? [];
}

export const PROCESS_WITHIN_SECONDS = 24 * 60 * 60;

const when = (seconds: number) => new Date(seconds * 1000).toLocaleString('id-ID', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
}) + ' WIB';

type CardOrder = Pick<Order, 'status' | 'payment' | 'shipping' | 'reservation_expires_at' | 'cancellation' | 'preorder_days' | 'refund'>;

export const ORDER_STATUS_LABEL: Record<Order['status'], string> = {
  awaiting_payment: 'Belum bayar', paid: 'Perlu dikirim', processing: 'Sudah diproses', shipped: 'Dikirim',
  completed: 'Selesai', cancelled: 'Dibatalkan',
};

// The one line under an order card that says what happens next.
export function orderNote(order: CardOrder, nowSeconds: number): { text: string; urgent: boolean } {
  if (order.refund?.status === 'manual') return { text: 'Refund perlu ditransfer. Buka rinciannya untuk melihat rekening pembeli.', urgent: true };
  if (order.refund?.status === 'queued') return { text: 'Refund sedang diproses otomatis.', urgent: false };
  if (order.status === 'cancelled') {
    if (order.refund?.status === 'sent') return { text: 'Dibatalkan. Refund sudah dikirim.', urgent: false };
    const reason = order.cancellation?.reason;
    if (order.payment.status === 'paid') return { text: 'Sudah dibayar lalu dibatalkan, refund belum tercatat. Kembalikan dana lewat dashboard Midtrans.', urgent: true };
    return { text: reason ? `Dibatalkan ${order.cancellation?.by === 'seller' ? 'toko' : 'pembeli'}: ${reason}` : isCod(order) ? 'Pesanan COD dibatalkan, tidak ada uang yang diterima.' : 'Dibatalkan sebelum dibayar.', urgent: false };
  }
  if (FAILED.includes(order.shipping.provider_status ?? '')) return { text: `${shippingLabel(order.shipping)}. Pilih kirim ulang atau ${isCod(order) ? 'batalkan' : 'refund'} di rincian pesanan.`, urgent: true };
  if (order.status === 'awaiting_payment') {
    const until = toEpochSeconds(order.reservation_expires_at);
    return { text: until ? `Menunggu pembayaran sampai ${when(until)}.` : 'Menunggu pembayaran pembeli.', urgent: false };
  }
  if (order.status === 'paid') {
    if (order.shipping.pickup_state === 'review') return { text: 'Jawaban kurir belum pasti. Tekan Atur Pengiriman untuk memastikan, kurir tidak dipesan dua kali.', urgent: true };
    if (order.shipping.pickup_error) return { text: `Pickup ditolak. ${pickupRefusal(order.shipping.pickup_error)}`, urgent: true };
    const paidAt = toEpochSeconds(acceptedAt(order));
    if (!paidAt) return { text: 'Atur pengiriman pesanan ini.', urgent: false };
    const due = paidAt + shipWithinSeconds(order);
    const kind = preorderDays({ preorderDays: order.preorder_days }) ? 'Pre-Order. ' : '';
    return due <= nowSeconds
      ? { text: `${kind}Terlambat diproses, target ${when(due)}.`, urgent: true }
      : { text: `${kind}Atur pengiriman sebelum ${when(due)}.`, urgent: false };
  }
  if (order.status === 'processing' && waybillReplaced(order.shipping)) return { text: 'Nomor resi diganti kurir. Pastikan paket memakai label terbaru.', urgent: true };
  if (order.status === 'processing') return { text: 'Menunggu kurir mengambil paket.', urgent: false };
  if (order.status === 'shipped') return { text: order.shipping.status === 'delivered' ? 'Paket tiba, menunggu pembeli menyelesaikan pesanan.' : 'Paket sedang dikirim ke pembeli.', urgent: false };
  return { text: 'Pesanan sudah selesai.', urgent: false };
}

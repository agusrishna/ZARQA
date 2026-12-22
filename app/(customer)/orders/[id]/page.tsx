'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { completeOrder, refreshPaymentStatus } from '@/lib/functions/callable';
import { hasReviewed } from '@/lib/data/reviews';
import { useCart } from '@/lib/data/cart';
import { ReviewFormSheet } from '@/components/customer/ReviewFormSheet';
import { RefundStatus } from '@/components/customer/RefundStatus';
import { OrderReturnPanel } from '@/components/customer/OrderReturnPanel';
import { OrderTimeline } from '@/components/customer/OrderTimeline';
import { ShippingStatus } from '@/components/customer/ShippingStatus';
import { useAuth } from '@/lib/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import type { Order, OrderItem } from '@/lib/types/order';
import { preorderDays, shipWithinSeconds } from '@/lib/product/preorder';
import { toEpochSeconds } from '@/lib/firestoreTime';
import { formatRupiah } from '@/lib/format';
import { OrderAmounts } from '@/components/OrderAmounts';
import { paymentDeadline, useSecondsLeft } from '@/components/customer/PaymentInstructions';
import { CancelOrderSheet } from '@/components/customer/OrderPaymentSheets';
import { canCancelCod, isCod } from '@/lib/payment/cod';
import { CANCEL_REASONS, formatCountdown, formatDeadline, paymentChannel } from '@/lib/payment/channels';

/** Shopee's unpaid-order banner and payment method row. */
function UnpaidSummary({ order }: { order: Order }) {
  const deadline = paymentDeadline(order);
  const left = useSecondsLeft(deadline);
  const due = formatDeadline(deadline);
  const pay = `/orders/${encodeURIComponent(order.id)}/pay`;
  return (
    <>
      <section aria-label="Menunggu pembayaran" className="rounded-lg bg-accent p-4 text-white">
        <p className="font-semibold">Menunggu Pembayaran</p>
        <p className="text-sm opacity-90">
          {left !== null && left > 0
            ? <>Bayar dalam <span className="font-mono font-semibold">{formatCountdown(left)}</span>{due && <> · sebelum {due} WIB</>}</>
            : 'Batas waktu pembayaran habis. Pesanan akan dibatalkan otomatis.'}
        </p>
      </section>
      <Link href={`${pay}?ubah=1`} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 p-3 text-sm">
        <span>
          <span className="block text-xs text-neutral-500">Metode Pembayaran</span>
          <span className="font-medium text-neutral-900">{paymentChannel(order.payment.channel)?.label ?? 'Belum dipilih'}</span>
        </span>
        <span className="text-sm font-medium text-accent">Ubah ›</span>
      </Link>
    </>
  );
}

/** When a pre-order ships, until it is on its way. */
/** Shopee tells the buyer to have the cash ready until the courier has been. */
function CodSummary({ order }: { order: Order }) {
  return (
    <section aria-label="Bayar di Tempat" className="rounded-lg bg-accent p-4 text-white">
      <p className="font-semibold">Bayar di Tempat (COD)</p>
      <p className="text-sm opacity-90">Siapkan uang tunai <strong className="font-semibold">{formatRupiah(order.financials.total)}</strong> untuk kurir. Bayar dulu, baru paket dibuka.</p>
    </section>
  );
}

function PreorderNote({ order }: { order: Order }) {
  const days = preorderDays({ preorderDays: order.preorder_days });
  if (!days || !['awaiting_payment', 'paid', 'processing'].includes(order.status)) return null;
  const paidAt = toEpochSeconds(order.payment.paid_at);
  const due = paidAt && new Date((paidAt + shipWithinSeconds(order)) * 1000)
    .toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
  return (
    <p className="rounded-lg bg-accent-soft p-3 text-sm text-neutral-800">
      <strong className="font-semibold">Pre-Order.</strong> {due ? `Dikirim paling lambat ${due}.` : `Dikirim paling lambat ${days} hari setelah pembayaran diterima.`}
    </p>
  );
}

const STATUS_LABEL: Record<Order['status'], string> = {
  awaiting_payment: 'Menunggu Pembayaran',
  paid: 'Sudah Dibayar',
  processing: 'Diproses',
  shipped: 'Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const cart = useCart();
  const { user } = useAuth();
  const [orderState, setOrderState] = useState<{ id: string; order: Order | null; error: string }>();
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState(false);
  const [reviewedSkus, setReviewedSkus] = useState<Set<string>>(new Set());
  const [reviewTarget, setReviewTarget] = useState<OrderItem | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState('');
  const invalidId = !id || id.includes('/');
  const order = orderState?.id === id ? orderState.order : null;

  useEffect(() => {
    if (invalidId) return;
    return onSnapshot(doc(db, 'orders', id), (snap) => {
      setOrderState({ id, order: snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } : null, error: '' });
    }, () => {
      setOrderState({ id, order: null, error: 'Pesanan belum dapat dimuat. Coba lagi.' });
    });
  }, [id, invalidId]);

  const pendingPayment = order?.payment.status === 'pending' && order.status === 'awaiting_payment';
  const cancelCod = !!order && canCancelCod(order);
  useEffect(() => {
    // A late payment notification must not leave a paid order waiting:
    // ask Midtrans once when a pending order opens. The snapshot shows the result.
    if (pendingPayment) refreshPaymentStatus(id).catch(() => {});
  }, [id, pendingPayment]);

  useEffect(() => {
    if (!order || order.status !== 'completed') return;
    Promise.all(
      order.items.map(async (item) => ({ sku: item.sku, reviewed: await hasReviewed(order.id, item.productId) }))
    ).then((results) => {
      setReviewedSkus(new Set(results.filter((r) => r.reviewed).map((r) => r.sku)));
    });
  }, [order]);

  if (invalidId) return <p role="alert" className="p-6 text-center text-red-700">Nomor pesanan tidak valid.</p>;
  if (!orderState || orderState.id !== id) return <p role="status" className="p-6 text-center text-neutral-500">Memuat pesanan...</p>;
  if (orderState.error) return <p role="alert" className="p-6 text-center text-red-700">{orderState.error}</p>;
  if (!order) return <p role="status" className="p-6 text-center text-neutral-500">Pesanan tidak ditemukan.</p>;

  async function handleComplete() {
    setCompleting(true);
    setCompleteError(false);
    try {
      await completeOrder(id);
    } catch {
      setCompleteError(true);
    } finally {
      setCompleting(false);
    }
  }

  async function handleReorder() {
    if (!order) return;
    setReordering(true);
    setReorderError(false);
    try {
      await cart.addItems(order.items.map(item => ({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        image: item.image,
        price: item.price_at_purchase,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
      })));
      router.push('/cart');
    } catch {
      setReorderError(true);
    } finally {
      setReordering(false);
    }
  }

  return (
    <div className={`space-y-4 p-4 ${pendingPayment || cancelCod ? 'pb-24' : ''}`}>
      <div className="rounded-lg border border-neutral-200 p-3">
        <p className="text-xs text-neutral-500">No. Pesanan</p>
        <p className="font-mono text-sm font-semibold">{order.id}</p>
        <p className="mt-2 inline-block rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">
          {isCod(order) && order.status === 'paid' ? 'Sedang Dikemas' : STATUS_LABEL[order.status]}
        </p>
      </div>

      {pendingPayment && <UnpaidSummary order={order} />}
      {order.payment.status === 'cod' && order.shipping.status !== 'cancelled'
        && order.shipping.provider_status !== 'return_in_transit' && <CodSummary order={order} />}
      {order.status === 'cancelled' && order.cancellation && (
        <p className="rounded-lg bg-neutral-100 p-3 text-sm text-neutral-700">
          {order.cancellation.by === 'seller' ? `Dibatalkan oleh toko · ${order.cancellation.reason}`
            : `Dibatalkan oleh kamu · ${CANCEL_REASONS.find(r => r.id === order.cancellation?.reason)?.label ?? 'Lainnya'}`}
        </p>
      )}
      {notice && <p role="status" className="rounded-lg bg-accent-soft p-3 text-sm text-neutral-800">{notice}</p>}

      <PreorderNote order={order} />
      <OrderTimeline order={order} />
      <ShippingStatus order={order} />
      <RefundStatus order={order} />
      <OrderReturnPanel key={order.id} order={order} />

      <div className="space-y-2 rounded-lg border border-neutral-200 p-3">
        {order.items.map((item) => (
          <div key={item.sku} className="flex items-center justify-between gap-2 text-sm">
            <span>{item.name} ({item.color}, {item.size}) x{item.quantity}</span>
            <div className="flex items-center gap-2">
              <span>{formatRupiah(item.price_at_purchase * item.quantity)}</span>
              {order.status === 'completed' && !reviewedSkus.has(item.sku) && (
                <button onClick={() => setReviewTarget(item)} className="text-xs font-semibold text-neutral-900 underline">
                  Nilai
                </button>
              )}
            </div>
          </div>
        ))}
        <OrderAmounts financials={order.financials} />
      </div>

      <div className="rounded-lg border border-neutral-200 p-3 text-sm text-neutral-600">
        <p className="font-medium text-neutral-900">Alamat Pengiriman</p>
        <p>{order.shipping.customer_name} · {order.shipping.phone}</p>
        <p>{order.shipping.address.detail}, {order.shipping.address.district}, {order.shipping.address.city}, {order.shipping.address.province} {order.shipping.address.postalCode}</p>
        {order.shipping.waybill_number && <p className="mt-1">No. Resi: <span className="font-mono">{order.shipping.waybill_number}</span></p>}
      </div>


      {order.shipping.status === 'delivered' && order.status !== 'completed' && (
        <Button className="w-full" onClick={handleComplete} disabled={completing}>
          {completing ? 'Memproses...' : 'Selesaikan Pesanan'}
        </Button>
      )}
      {completeError && <p role="alert" className="text-sm text-red-700">Pesanan belum bisa diselesaikan. Periksa status terbaru lalu coba lagi.</p>}

      {reorderError && <p role="alert" className="text-sm text-neutral-800">Produk belum masuk keranjang. Coba lagi.</p>}
      {(order.status === 'completed' || order.status === 'cancelled') && (
        <Button variant="secondary" className="w-full" onClick={handleReorder} disabled={reordering}>
          {reordering ? 'Menambahkan...' : 'Beli Lagi'}
        </Button>
      )}

      {user && user.uid === order.userId && (
        <Link href={`/chat/${encodeURIComponent(order.id)}`} className="flex items-center justify-center gap-2 rounded-lg border border-accent py-2.5 text-sm font-semibold text-accent">
          Chat ZARQA tentang pesanan ini
        </Link>
      )}

      {pendingPayment && (
        <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto grid w-full max-w-3xl grid-cols-2 gap-2 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setCancelling(true)} className="rounded-md border border-neutral-300 py-2.5 text-sm font-semibold text-neutral-800">
            Batalkan Pesanan
          </button>
          <Link href={`/orders/${encodeURIComponent(order.id)}/pay`} className="rounded-md bg-accent py-2.5 text-center text-sm font-semibold text-white">
            Bayar Sekarang
          </Link>
        </div>
      )}
      {cancelCod && (
        <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto w-full max-w-3xl border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button type="button" onClick={() => setCancelling(true)} className="w-full rounded-md border border-neutral-300 py-2.5 text-sm font-semibold text-neutral-800">
            Batalkan Pesanan
          </button>
        </div>
      )}
      <CancelOrderSheet orderId={order.id} open={cancelling} onOpenChange={setCancelling}
        onDone={(result) => setNotice(result === 'paid' ? 'Pesanan ini ternyata sudah dibayar, jadi tidak dibatalkan.' : 'Pesanan dibatalkan. Voucher dan poin sudah dikembalikan.')} />

      {reviewTarget && (
        <ReviewFormSheet
          open={!!reviewTarget}
          onOpenChange={(open) => !open && setReviewTarget(null)}
          orderId={order.id}
          productId={reviewTarget.productId}
          productName={reviewTarget.name}
          onSubmitted={() => setReviewedSkus((prev) => new Set(prev).add(reviewTarget.sku))}
        />
      )}
    </div>
  );
}

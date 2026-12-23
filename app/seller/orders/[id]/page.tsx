'use client';

import Link from 'next/link';

import { use, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order, PaymentStatus } from '@/lib/types/order';
import { ORDER_STATUS_LABEL } from '@/lib/seller/orderTabs';
import { useRole } from '@/lib/auth/useRole';
import { CircleDollarSign, ClipboardList, MapPin, MessageCircle, Truck } from 'lucide-react';
import { biteshipRequestPickup } from '@/lib/functions/callable';
import { toEpochSeconds } from '@/lib/firestoreTime';
import { acceptedAt, canShip, isCod } from '@/lib/payment/cod';
import { shipWithinSeconds } from '@/lib/product/preorder';
import { canPrintLabel, canRequestPickup } from '@/lib/seller/bulkActions';
import type { PickupBatchOutcome } from '@/lib/shipping/pickupBatch';
import { PickupBatchFeedback } from '@/components/seller/PickupBatchFeedback';
import { OrderedItem, PaymentInformation } from '@/components/seller/OrderDetailParts';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { ShipmentFollowup } from '@/components/seller/ShipmentFollowup';
import { CodPanel } from '@/components/seller/CodPanel';
import { RefundPanel } from '@/components/seller/RefundPanel';
import { ParcelStock } from '@/components/seller/ParcelStock';
import { formatShippingTime, shippingHistory, shippingLabel, shippingNeedsAttention } from '@/lib/shipping/status';

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: 'Belum dibayar', cod: 'COD, belum diterima', paid: 'Lunas', expired: 'Lewat batas waktu', failed: 'Gagal', refunded: 'Sudah direfund',
};

const card = 'rounded-lg border border-neutral-200 bg-white p-3';
const heading = 'flex items-center gap-2 text-[15px] font-medium text-neutral-900';

export default function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [result, setResult] = useState<{ id: string; order: Order | null; error: string }>();
  const { hasRole } = useRole();
  const canFollowup = hasRole('operations', 'returns_manager');
  const canRestockParcel = hasRole('returns_manager', 'warehouse_manager');
  const canChat = hasRole('operations', 'customer_support');
  const seesCosts = hasRole('finance');
  const [history, setHistory] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [pickup, setPickup] = useState<{ outcome?: PickupBatchOutcome; error?: string }>({});
  const [now] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    return onSnapshot(doc(db, 'orders', id), (snap) => {
      setResult({ id, order: snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } : null, error: '' });
    }, () => {
      setResult({ id, order: null, error: 'Pesanan belum dapat dimuat. Coba lagi.' });
    });
  }, [id]);

  if (!result || result.id !== id) return <p role="status" className="text-neutral-500">Memuat pesanan...</p>;
  if (result.error) return <p role="alert" className="text-red-700">{result.error}</p>;
  if (!result.order) return <p role="status" className="text-neutral-600">Pesanan tidak ditemukan.</p>;
  const order = result.order;
  const paidAt = toEpochSeconds(acceptedAt(order));
  const waiting = canShip(order) && order.shipping.status === 'pending' && !order.shipping.pickup_state && !order.shipping.biteship_order_id;
  const due = waiting && paidAt !== undefined ? paidAt + shipWithinSeconds(order) : null;
  const canPickup = canRequestPickup(order);
  const canLabel = canPrintLabel(order);

  async function requestPickup() {
    setConfirming(false); setRequesting(true); setPickup({});
    try { setPickup({ outcome: await biteshipRequestPickup([order.id]) }); }
    catch (caught) { setPickup({ error: caught instanceof Error ? caught.message : 'Status pickup belum pasti. Periksa pesanan sebelum mencoba lagi.' }); }
    finally { setRequesting(false); }
  }

  return (
    <div className="max-w-xl space-y-3 pb-20 lg:pb-0">
      <div className="rounded-lg bg-accent p-4 text-white">
        <p className="flex items-center gap-2 text-base font-semibold"><ClipboardList size={20} aria-hidden="true" />{waiting ? 'Perlu Dikirim' : ORDER_STATUS_LABEL[order.status]}</p>
        <p className="mt-1 text-sm text-white/90">
          {due === null ? `Pengiriman: ${shippingLabel(order.shipping)}`
            : now > due ? `Sudah lewat batas kirim ${formatShippingTime(due)}. Atur pengiriman secepatnya.`
            : `Supaya tidak terlambat, atur pengiriman paling lambat ${formatShippingTime(due)}.`}
        </p>
        <p className="mt-2 text-xs text-white/80">No. Pesanan <span className="font-mono">{order.id}</span> · Pembayaran: {PAYMENT_LABEL[order.payment.status]}</p>
      </div>

      {shippingNeedsAttention(order.shipping) && (
        <p role="status" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          Perlu tindakan: {shippingLabel(order.shipping)}. Pilih kirim ulang atau {order.payment.method === 'cod' ? 'batalkan' : 'refund'} di bawah.
        </p>
      )}
      {/* One order: the page itself shows success, so the summary is only for a problem. */}
      {pickup.outcome && pickup.outcome.issues.length + pickup.outcome.unconfirmed.length + pickup.outcome.notAttempted.length > 0 && <PickupBatchFeedback outcome={pickup.outcome} />}
      {pickup.error && <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{pickup.error}</p>}

      <section className={card}>
        <h2 className={heading}><MapPin size={18} className="text-accent" aria-hidden="true" />Alamat Pengiriman</h2>
        <div className="mt-1 pl-[26px] text-sm text-neutral-600">
          <p>{order.shipping.customer_name}</p>
          <p>{order.shipping.phone}</p>
          <p>{order.shipping.address.detail}, {order.shipping.address.district}, {order.shipping.address.city}, {order.shipping.address.province} {order.shipping.address.postalCode}</p>
          {hasRole('customer_support', 'operations') && !order.userId.startsWith('deleted-') && <Link href={`/seller/customers/${order.userId}`} className="text-xs underline">Lihat profil pelanggan</Link>}
        </div>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className={heading}><Truck size={18} className="text-accent" aria-hidden="true" />Informasi Pengiriman</h2>
          {shippingHistory(order).length > 0 && <button type="button" aria-expanded={history} onClick={() => setHistory(!history)} className="-my-2 min-h-11 px-2 text-sm font-medium text-accent">{history ? 'Tutup' : 'Lihat'}</button>}
        </div>
        <div className="pl-[26px] text-sm text-neutral-600">
          <p className="mt-1 text-neutral-900">{isCod(order) ? 'COD' : 'Non-tunai'} · {order.shipping.courier.toUpperCase()} {order.shipping.courier_service}</p>
          <p>{shippingLabel(order.shipping)}</p>
          {history && (
            <ol aria-label="Riwayat pengiriman" className="mt-2 space-y-1 border-t border-neutral-100 pt-2 text-xs">
              {shippingHistory(order).map((entry, i) => (
                <li key={`${entry.at}-${i}`} className="flex justify-between gap-2"><span>{entry.label}</span><span className="text-neutral-400">{formatShippingTime(entry.at)}</span></li>
              ))}
            </ol>
          )}
        {order.shipping.origin && <p className="mt-1 text-sm font-medium">Kirim dari gudang {order.shipping.origin.name}</p>}
        {order.shipping.waybill_number && <p className="mt-1 text-sm">No. Resi: <span className="font-mono">{order.shipping.waybill_number}</span></p>}
        {!!order.shipping.auto_pickup_at && order.shipping.status === 'pending' && !order.shipping.pickup_state && (
          <p className="mt-1 text-sm text-accent">Driver dipanggil otomatis mulai {formatShippingTime(order.shipping.auto_pickup_at)}. Siapkan paketnya.</p>
        )}
        {order.shipping.followup && (
          <p className="mt-2 text-sm">
            Tindak lanjut: {order.shipping.followup.action === 'reship' ? 'Kirim ulang' : order.payment.method === 'cod' ? 'Dibatalkan' : 'Dibatalkan dan direfund'} · {formatShippingTime(order.shipping.followup.at)}
            <span className="block text-xs text-neutral-600">{order.shipping.followup.note}</span>
          </p>
        )}
        {order.shipping.parcel_stock && (
          <p className="mt-1 text-sm">Paket kembali: {order.shipping.parcel_stock === 'restocked' ? 'barang layak jual sudah kembali ke stok' : 'tidak ada barang yang kembali ke stok'}</p>
        )}
        {(order.shipping.previous_shipments ?? []).length > 0 && (
          <p className="mt-1 text-xs text-neutral-500">
            Resi sebelumnya: {(order.shipping.previous_shipments ?? []).map((item) => item.waybill_number || item.biteship_order_id || '-').join(', ')}
          </p>
        )}
        </div>
      </section>

      <CodPanel order={order} canAct={canFollowup} />
      <RefundPanel order={order} />
      {canFollowup && <ShipmentFollowup order={order} />}
      {canRestockParcel && <ParcelStock order={order} />}

      <section className={card}>
        <ul className="divide-y divide-neutral-100">
          {order.items.map((item) => <OrderedItem key={item.sku} item={item} />)}
        </ul>
      </section>

      <section className={card}>
        <h2 className={`${heading} mb-2`}><CircleDollarSign size={18} className="text-accent" aria-hidden="true" />Informasi Pembayaran</h2>
        <PaymentInformation order={order} showCosts={seesCosts} />
      </section>

      {canChat && !order.userId.startsWith('deleted-') && (
        <Link href={`/seller/messages/${encodeURIComponent(order.id)}`} className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-accent bg-white text-sm font-semibold text-accent"><MessageCircle size={18} aria-hidden="true" />Chat pembeli</Link>
      )}

      {(canPickup || canLabel) && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
          {canPickup
            ? <button type="button" onClick={() => setConfirming(true)} disabled={requesting} className="mx-auto flex min-h-12 w-full max-w-xl items-center justify-center rounded-lg bg-accent font-semibold text-white disabled:opacity-40">{requesting ? 'Memanggil kurir…' : 'Atur Pengiriman'}</button>
            : <Link href={`/seller/orders/print-awb?ids=${encodeURIComponent(order.id)}`} target="_blank" className="mx-auto flex min-h-12 w-full max-w-xl items-center justify-center rounded-lg bg-accent font-semibold text-white">Cetak Resi</Link>}
        </div>
      )}
      <BottomSheet open={confirming} onOpenChange={setConfirming} title="Atur pengiriman"
        footer={<button type="button" onClick={() => void requestPickup()} className="min-h-12 w-full rounded-md bg-accent font-semibold text-white">Minta kurir jemput</button>}>
        <p className="text-sm text-neutral-700">Kurir {order.shipping.courier.toUpperCase()} {order.shipping.courier_service} dipesan lewat Biteship. Pastikan barangnya sudah siap dikemas.</p>
      </BottomSheet>
    </div>
  );
}

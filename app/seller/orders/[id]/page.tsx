'use client';

import Link from 'next/link';

import { use, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order, PaymentStatus } from '@/lib/types/order';
import { ORDER_STATUS_LABEL } from '@/lib/seller/orderTabs';
import { useRole } from '@/lib/auth/useRole';
import { MessageCircle } from 'lucide-react';
import { ShipmentFollowup } from '@/components/seller/ShipmentFollowup';
import { CodPanel } from '@/components/seller/CodPanel';
import { RefundPanel } from '@/components/seller/RefundPanel';
import { ParcelStock } from '@/components/seller/ParcelStock';
import { formatShippingTime, shippingHistory, shippingLabel, shippingNeedsAttention } from '@/lib/shipping/status';
import { OrderAmounts } from '@/components/OrderAmounts';

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: 'Belum dibayar', cod: 'COD, belum diterima', paid: 'Lunas', expired: 'Lewat batas waktu', failed: 'Gagal', refunded: 'Sudah direfund',
};

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

export default function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [result, setResult] = useState<{ id: string; order: Order | null; error: string }>();
  const { hasRole } = useRole();
  const canFollowup = hasRole('operations', 'returns_manager');
  const canRestockParcel = hasRole('returns_manager', 'warehouse_manager');
  const canChat = hasRole('operations', 'customer_support');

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

  return (
    <div className="max-w-xl space-y-4">
      <div className="rounded-lg border border-neutral-200 bg-white p-3">
        <p className="text-xs text-neutral-500">No. Pesanan</p>
        <p className="font-mono text-sm font-semibold">{order.id}</p>
        <p className="mt-1 text-sm">Status: {ORDER_STATUS_LABEL[order.status]} · Pembayaran: {PAYMENT_LABEL[order.payment.status]} · Pengiriman: {shippingLabel(order.shipping)}</p>
        {shippingNeedsAttention(order.shipping) && (
          <p role="status" className="mt-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900">
            Perlu tindakan: {shippingLabel(order.shipping)}. Pilih kirim ulang atau {order.payment.method === 'cod' ? 'batalkan' : 'refund'} di bawah.
          </p>
        )}
        {shippingHistory(order).length > 0 && (
          <ol aria-label="Riwayat pengiriman" className="mt-2 space-y-1 border-t border-neutral-100 pt-2 text-xs text-neutral-600">
            {shippingHistory(order).map((entry, i) => (
              <li key={`${entry.at}-${i}`} className="flex justify-between gap-2">
                <span>{entry.label}</span>
                <span className="text-neutral-400">{formatShippingTime(entry.at)}</span>
              </li>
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

      <CodPanel order={order} canAct={canFollowup} />
      <RefundPanel order={order} />
      {canFollowup && <ShipmentFollowup order={order} />}
      {canRestockParcel && <ParcelStock order={order} />}

      <div className="space-y-2 rounded-lg border border-neutral-200 bg-white p-3">
        {order.items.map((item) => (
          <div key={item.sku} className="flex justify-between text-sm">
            <span>{item.name} ({item.color}, {item.size}) x{item.quantity}</span>
            <span>{formatRupiah(item.price_at_purchase * item.quantity)}</span>
          </div>
        ))}
        <OrderAmounts financials={order.financials} />
      </div>

      <div className="rounded-lg border border-neutral-200 bg-white p-3 text-sm text-neutral-600">
        <p className="font-medium text-neutral-900">Alamat Pengiriman</p>
        <p>{order.shipping.customer_name} · {order.shipping.phone}</p>
        {hasRole('customer_support', 'operations') && !order.userId.startsWith('deleted-') && <Link href={`/seller/customers/${order.userId}`} className="text-xs underline">Lihat profil pelanggan</Link>}
        <p>{order.shipping.address.detail}, {order.shipping.address.district}, {order.shipping.address.city}, {order.shipping.address.province} {order.shipping.address.postalCode}</p>
      </div>

      {canChat && !order.userId.startsWith('deleted-') && (
        <Link href={`/seller/messages/${encodeURIComponent(order.id)}`} className="flex min-h-12 items-center justify-center gap-2 rounded-lg border border-accent bg-white text-sm font-semibold text-accent"><MessageCircle size={18} aria-hidden="true" />Chat pembeli</Link>
      )}
    </div>
  );
}

'use client';

import { use, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

export default function SellerOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<Order | null>(null);

  useEffect(() => {
    return onSnapshot(doc(db, 'orders', id), (snap) => {
      if (snap.exists()) setOrder({ id: snap.id, ...(snap.data() as Omit<Order, 'id'>) });
    });
  }, [id]);

  if (!order) return <p className="text-neutral-500">Memuat pesanan...</p>;

  return (
    <div className="max-w-xl space-y-4">
      <div className="rounded-lg border border-neutral-200 bg-white p-3">
        <p className="text-xs text-neutral-500">No. Pesanan</p>
        <p className="font-mono text-sm font-semibold">{order.id}</p>
        <p className="mt-1 text-sm">Status: {order.status} · Pembayaran: {order.payment.status} · Pengiriman: {order.shipping.status}</p>
        {order.shipping.waybill_number && <p className="mt-1 text-sm">No. Resi: <span className="font-mono">{order.shipping.waybill_number}</span></p>}
      </div>

      <div className="space-y-2 rounded-lg border border-neutral-200 bg-white p-3">
        {order.items.map((item) => (
          <div key={item.sku} className="flex justify-between text-sm">
            <span>{item.name} ({item.color}, {item.size}) x{item.quantity}</span>
            <span>{formatRupiah(item.price_at_purchase * item.quantity)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-neutral-200 pt-2 font-semibold">
          <span>Total</span>
          <span>{formatRupiah(order.financials.total)}</span>
        </div>
      </div>

      <div className="rounded-lg border border-neutral-200 bg-white p-3 text-sm text-neutral-600">
        <p className="font-medium text-neutral-900">Alamat Pengiriman</p>
        <p>{order.shipping.customer_name} · {order.shipping.phone}</p>
        <p>{order.shipping.address.detail}, {order.shipping.address.district}, {order.shipping.address.city}, {order.shipping.address.province} {order.shipping.address.postalCode}</p>
      </div>
    </div>
  );
}

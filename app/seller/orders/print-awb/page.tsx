'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Order } from '@/lib/types/order';

export default function PrintAwbPage() {
  return (
    <Suspense fallback={<p className="p-6 text-center text-neutral-500">Memuat...</p>}>
      <PrintAwbPageInner />
    </Suspense>
  );
}

function PrintAwbPageInner() {
  const params = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    Promise.all(ids.map((id) => getDoc(doc(db, 'orders', id)))).then((snaps) => {
      setOrders(
        snaps
          .filter((s) => s.exists())
          .map((s) => ({ id: s.id, ...(s.data() as Omit<Order, 'id'>) }))
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.toString()]);

  return (
    <div className="p-4 print:p-0">
      <button onClick={() => window.print()} className="mb-4 rounded-md bg-neutral-900 px-4 py-2 text-sm text-white print:hidden">
        Cetak
      </button>
      <div className="space-y-4">
        {orders.map((order) => (
          <div key={order.id} className="break-after-page rounded-md border-2 border-neutral-900 p-4 text-sm">
            <p className="text-xs text-neutral-500">ZARQA FASHION — LABEL PENGIRIMAN</p>
            <p className="mt-2 font-mono text-lg font-bold">{order.shipping.waybill_number}</p>
            <p className="mt-2 text-xs text-neutral-500">Kurir</p>
            <p className="font-semibold uppercase">{order.shipping.courier} {order.shipping.courier_service}</p>
            <p className="mt-2 text-xs text-neutral-500">Penerima</p>
            <p className="font-semibold">{order.shipping.customer_name} · {order.shipping.phone}</p>
            <p>{order.shipping.address.detail}, {order.shipping.address.district}, {order.shipping.address.city}, {order.shipping.address.province} {order.shipping.address.postalCode}</p>
            <p className="mt-2 text-xs text-neutral-500">No. Pesanan</p>
            <p className="font-mono">{order.id}</p>
          </div>
        ))}
        {orders.length === 0 && <p className="text-neutral-500">Tidak ada pesanan untuk dicetak.</p>}
      </div>
    </div>
  );
}

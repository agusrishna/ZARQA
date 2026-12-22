'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { ChevronRight } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { formatRupiah } from '@/lib/format';
import { ORDER_STATUS_LABEL } from '@/lib/seller/orderTabs';
import { OrderChat } from '@/components/OrderChat';
import { Avatar, EmptyState, ErrorNote, Loading, Thumb } from '@/components/seller/SellerUi';
import { isShopRoom } from '@/lib/chat/room';
import type { Order } from '@/lib/types/order';

export default function SellerChatRoomPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = decodeURIComponent(use(params).orderId);
  return isShopRoom(id) ? <ShopRoom key={id} id={id} /> : <OrderRoom id={id} />;
}

/** A buyer's questions to the shop, before or apart from any order. */
function ShopRoom({ id }: { id: string }) {
  const { user } = useAuth();
  const { hasRole } = useRole();
  const canChat = hasRole('customer_support', 'operations');
  const [name, setName] = useState('Pembeli');
  useEffect(() => {
    if (!canChat) return;
    return onSnapshot(doc(db, 'order_chats', id), (snapshot) => setName(String(snapshot.data()?.buyerName || 'Pembeli')), () => undefined);
  }, [id, canChat]);
  if (!canChat) return <p className="text-neutral-700">Halaman ini khusus staf layanan pelanggan.</p>;
  if (!user) return <Loading>Memuat chat…</Loading>;
  return (
    <section className="mx-auto grid grid-cols-1 max-w-2xl gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} size={40} />
        <div className="min-w-0"><h1 className="truncate text-base font-semibold text-neutral-900">{name}</h1><p className="text-xs text-neutral-600">Tanya sebelum membeli</p></div>
      </div>
      <OrderChat orderId={id} buyerId={id.slice('shop-'.length)} viewer="staff" uid={user.uid} reply={{}} />
    </section>
  );
}

/** One buyer conversation with the order it is about on top. */
function OrderRoom({ id }: { id: string }) {
  const { user } = useAuth();
  const { hasRole } = useRole();
  const canChat = hasRole('customer_support', 'operations');
  const [state, setState] = useState<{ id: string; order?: Order | null; error?: string }>();

  useEffect(() => {
    if (!canChat) return;
    return onSnapshot(doc(db, 'orders', id),
      (snapshot) => setState({ id, order: snapshot.exists() ? { id: snapshot.id, ...(snapshot.data() as Omit<Order, 'id'>) } : null }),
      () => setState({ id, error: 'Chat belum dapat dimuat.' }));
  }, [id, canChat]);

  if (!canChat) return <p className="text-neutral-700">Halaman ini khusus staf layanan pelanggan.</p>;
  if (state?.error) return <ErrorNote>{state.error}</ErrorNote>;
  if (!state || state.id !== id || !user) return <Loading>Memuat chat…</Loading>;
  const order = state.order;
  if (!order) return <EmptyState title="Pesanan tidak ditemukan" />;
  const first = order.items[0];

  return (
    <section className="mx-auto grid grid-cols-1 max-w-2xl gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={order.shipping.customer_name} size={40} />
        <h1 className="min-w-0 truncate text-base font-semibold text-neutral-900">{order.shipping.customer_name}</h1>
      </div>
      <Link href={`/seller/orders/${encodeURIComponent(order.id)}`} className="flex items-center gap-3 rounded-xl bg-white p-3">
        <Thumb src={first?.image} size={52} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate text-neutral-900">{first?.name}</span>
          <span className="block text-neutral-600">{order.items.length} produk · {formatRupiah(order.financials.total)}</span>
          <span className="block font-medium text-accent">{ORDER_STATUS_LABEL[order.status]}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-neutral-400" aria-hidden="true" />
      </Link>
      <OrderChat orderId={order.id} buyerId={order.userId} viewer="staff" uid={user.uid}
        reply={{ status: order.status, waybill: order.shipping.waybill_number, courier: order.shipping.courier }} />
    </section>
  );
}

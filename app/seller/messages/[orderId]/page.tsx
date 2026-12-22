'use client';

import { use, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { SellerChatRoom } from '@/components/chat/SellerChatRoom';
import { EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

/** shop-{buyerId} is a buyer's conversation; an order id opens its buyer's. */
export default function SellerChatRoomPage({ params }: { params: Promise<{ orderId: string }> }) {
  const id = decodeURIComponent(use(params).orderId);
  const { user } = useAuth();
  const { hasRole, loading } = useRole();
  if (loading || !user) return <Loading>Memuat chat…</Loading>;
  if (!hasRole('customer_support', 'operations')) return <p className="text-neutral-700">Halaman ini khusus staf layanan pelanggan.</p>;
  return id.startsWith('shop-') ? <SellerChatRoom key={id} buyerId={id.slice(5)} uid={user.uid} /> : <OrderBuyerRoom key={id} orderId={id} uid={user.uid} />;
}

function OrderBuyerRoom({ orderId, uid }: { orderId: string; uid: string }) {
  const [buyer, setBuyer] = useState<{ id?: string; error?: string }>();
  useEffect(() => {
    let live = true;
    getDoc(doc(db, 'orders', orderId)).then(
      (snapshot) => { if (live) setBuyer({ id: snapshot.data()?.userId }); },
      () => { if (live) setBuyer({ error: 'Chat belum dapat dimuat.' }); });
    return () => { live = false; };
  }, [orderId]);
  if (buyer?.error) return <ErrorNote>{buyer.error}</ErrorNote>;
  if (!buyer) return <Loading>Memuat chat…</Loading>;
  if (!buyer.id) return <EmptyState title="Pesanan tidak ditemukan" />;
  if (buyer.id.startsWith('deleted-')) return <EmptyState title="Akun pembeli sudah dihapus" />;
  return <SellerChatRoom buyerId={buyer.id} uid={uid} orderId={orderId} />;
}

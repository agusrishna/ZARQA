'use client';

import { Suspense, use } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { BuyerChatRoom } from '@/components/chat/BuyerChatRoom';

export default function ChatRoomPage(props: { params: Promise<{ orderId: string }> }) {
  return <Suspense fallback={<p role="status" className="p-6 text-center text-neutral-500">Memuat chat…</p>}><ChatRoom {...props} /></Suspense>;
}

/** /chat/toko is the buyer's conversation; an order id opens the same one and offers that order. */
function ChatRoom({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const product = useSearchParams().get('produk') ?? undefined;
  const { user, loading } = useAuth();
  if (!orderId || orderId.includes('/')) return <p role="alert" className="p-6 text-center text-red-700">Chat tidak valid.</p>;
  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat chat…</p>;
  if (!user) return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk membuka chat.</p>;
  // Notices from before conversations were joined link to shop-{uid}.
  const order = orderId === 'toko' || orderId.startsWith('shop-') ? undefined : decodeURIComponent(orderId);
  return <BuyerChatRoom key={user.uid} uid={user.uid} orderId={order} productId={product?.includes('/') ? undefined : product} />;
}

'use client';

import { Suspense, use } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth/AuthProvider';
import { BuyerChatRoom } from '@/components/chat/BuyerChatRoom';
import { shopRoomId } from '@/lib/chat/room';

export default function ChatRoomPage(props: { params: Promise<{ orderId: string }> }) {
  return <Suspense fallback={<p role="status" className="p-6 text-center text-neutral-500">Memuat chat…</p>}><ChatRoom {...props} /></Suspense>;
}

/** /chat/toko is the buyer's conversation with the shop; anything else is an order. */
function ChatRoom({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const product = useSearchParams().get('produk') ?? undefined;
  const { user, loading } = useAuth();
  if (!orderId || orderId.includes('/')) return <p role="alert" className="p-6 text-center text-red-700">Chat tidak valid.</p>;
  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat chat…</p>;
  if (!user) return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk membuka chat.</p>;
  const room = orderId === 'toko' ? shopRoomId(user.uid) : orderId;
  return <BuyerChatRoom key={room} orderId={room} uid={user.uid} productId={product?.includes('/') ? undefined : product} />;
}

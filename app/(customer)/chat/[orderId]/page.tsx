'use client';

import { use } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/AuthProvider';
import { BuyerChatRoom } from '@/components/chat/BuyerChatRoom';

export default function ChatRoomPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { user, loading } = useAuth();
  if (!orderId || orderId.includes('/')) return <p role="alert" className="p-6 text-center text-red-700">Chat tidak valid.</p>;
  if (loading) return <p role="status" className="p-6 text-center text-neutral-500">Memuat chat…</p>;
  if (!user) return <p className="p-6 text-center text-sm text-neutral-500"><Link href="/login" className="underline">Masuk</Link> untuk membuka chat.</p>;
  return <BuyerChatRoom key={orderId} orderId={orderId} uid={user.uid} />;
}

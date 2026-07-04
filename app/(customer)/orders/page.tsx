'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { Order } from '@/lib/types/order';
import { Tabs } from '@/components/ui/Tabs';
import { formatRupiah } from '@/lib/format';

const STATUS_LABEL: Record<Order['status'], string> = {
  awaiting_payment: 'Menunggu Pembayaran',
  paid: 'Sudah Dibayar',
  processing: 'Diproses',
  shipped: 'Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const TABS = [
  { value: 'all', label: 'Semua' },
  { value: 'unpaid', label: 'Belum Bayar' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'completed', label: 'Selesai' },
];

function matchesTab(order: Order, tab: string): boolean {
  if (tab === 'all') return true;
  if (tab === 'unpaid') return order.payment.status === 'pending';
  if (tab === 'shipped') return order.status === 'processing' || order.status === 'shipped';
  if (tab === 'completed') return order.status === 'completed';
  return true;
}

export default function MyOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState('all');

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'orders'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })));
    });
  }, [user]);

  const filtered = useMemo(() => orders.filter((o) => matchesTab(o, tab)), [orders, tab]);

  if (!authLoading && !user) {
    return <p className="p-6 text-center text-neutral-500">Silakan <a className="underline" href="/login">masuk</a> untuk melihat pesanan.</p>;
  }

  return (
    <div>
      <h1 className="p-4 pb-2 text-lg font-semibold text-neutral-900">Pesanan Saya</h1>
      <Tabs items={TABS} value={tab} onChange={setTab} />
      <div className="space-y-3 p-4">
        {filtered.length === 0 && <p className="text-sm text-neutral-500">Belum ada pesanan.</p>}
        {filtered.map((order) => (
          <Link
            key={order.id}
            href={`/orders/${order.id}`}
            className="block rounded-lg border border-neutral-200 p-3 text-sm"
          >
            <div className="flex justify-between">
              <span className="font-medium">{order.id}</span>
              <span className="text-neutral-500">{STATUS_LABEL[order.status]}</span>
            </div>
            <p className="text-neutral-500">{order.items.length} produk · {formatRupiah(order.financials.total)}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

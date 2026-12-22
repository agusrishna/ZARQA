'use client';

import { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { byCourier, canPick } from '@/lib/seller/pickingList';
import { loadResiDesign, type ResiSender } from '@/lib/seller/orderResiLabel';
import { BulkPrint, MAX_ORDERS } from '@/components/seller/BulkPrint';
import { EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';
import type { Order } from '@/lib/types/order';

export default function BulkPrintPage() {
  const { hasRole, loading } = useRole();
  if (loading) return <Loading>Memuat pesanan…</Loading>;
  if (!hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance')) {
    return <p className="text-sm text-neutral-700">Cetak massal hanya untuk staf yang menangani pesanan.</p>;
  }
  return <BulkPrintLoader />;
}

function BulkPrintLoader() {
  const [loaded, setLoaded] = useState<{ orders: Order[]; more: boolean; sender: ResiSender | null }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([
      getDocs(query(collection(db, 'orders'), where('status', 'in', ['paid', 'processing']), orderBy('createdAt', 'asc'), limit(MAX_ORDERS + 1))),
      // The warehouse line is optional: a label still prints without it.
      getDoc(doc(db, 'zarqa_settings', 'shipping')).then((snap) => (snap.data() as ResiSender | undefined) ?? null, () => null),
    ]).then(([snap, sender]) => {
      if (!active) return;
      const orders = snap.docs.slice(0, MAX_ORDERS).map((d) => ({ ...d.data(), id: d.id }) as Order).filter(canPick);
      setLoaded({ orders: byCourier(orders), more: snap.docs.length > MAX_ORDERS, sender });
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  if (failed) return <ErrorNote onRetry={() => { setFailed(false); setAttempt((n) => n + 1); }}>Pesanan belum dapat dimuat. Coba lagi.</ErrorNote>;
  if (!loaded) return <Loading>Memuat pesanan…</Loading>;
  if (!loaded.orders.length) return <EmptyState title="Belum ada pesanan yang perlu dikirim" />;
  return <BulkPrint {...loaded} design={loadResiDesign(window.localStorage)} />;
}

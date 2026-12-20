'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { collection, onSnapshot, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { prepareOrderPage, orderPageResult } from '@/lib/data/order-page';
import type { Order } from '@/lib/types/order';
import { activeReturnStatuses, returnLabels } from '@/lib/types/returns';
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
  { value: 'preparing', label: 'Disiapkan' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'returns', label: 'Retur' },
];

function pageLink(tab: string, navigation?: ['after' | 'before', string]) {
  const params = new URLSearchParams();
  if (tab !== 'all') params.set('tab', tab);
  if (navigation) params.set(...navigation);
  const query = params.toString();
  return query ? '/orders?'+query : '/orders';
}

export default function MyOrdersPage() {
  return <Suspense fallback={<p role="status" className="p-4">Memuat pesanan…</p>}><MyOrders/></Suspense>;
}

function MyOrders() {
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const requested = params.get('tab');
  const tab = TABS.some(item=>item.value===requested) ? requested! : 'all';
  const after = params.get('after');
  const before = params.get('before');

  if (loading) return <p role="status" className="p-4">Memuat pesanan…</p>;
  if (!user) return <p className="p-6 text-center text-neutral-500">Silakan <Link className="underline" href="/login">masuk</Link> untuk melihat pesanan.</p>;

  return (
    <div>
      <h1 className="p-4 pb-2 text-lg font-semibold text-neutral-900">Pesanan Saya</h1>
      <Tabs items={TABS} value={tab} ariaLabel="Status pesanan" onChange={value=>window.history.pushState(null,'',pageLink(value))}/>
      <BuyerOrderPage key={JSON.stringify([user.uid,tab,after,before])} uid={user.uid} tab={tab} after={after} before={before}/>
    </div>
  );
}

function OrderPageLink({href,rel,children}: {href:string;rel?:'prev'|'next';children:ReactNode}) {
  return (
    <Link href={href} rel={rel} prefetch={false} className="underline" onNavigate={event=>{
      event.preventDefault();
      window.history.pushState(null,'',href);
      window.scrollTo(0,0);
    }}>
      {children}
    </Link>
  );
}

function BuyerOrderPage({uid,tab,after,before}: {uid:string;tab:string;after:string|null;before:string|null}) {
  const [items,setItems]=useState<{orders:Order[];previous:string;next:string}>();
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);

  useEffect(() => {
    const filters = [where('userId','==',uid)];
    if(tab==='unpaid') filters.push(where('payment.status','==','pending'));
    if(tab==='preparing') filters.push(where('status','in',['paid','processing']));
    if(tab==='shipped') filters.push(where('status','==','shipped'));
    if(tab==='completed' || tab==='cancelled') filters.push(where('status','==',tab));
    if(tab==='returns') filters.push(where('return_request.status','in',[...activeReturnStatuses,'declined','closed_no_refund']));

    const page = prepareOrderPage(collection(db,'orders'),filters,{after,before});
    return onSnapshot(page.query,snapshot=>{
      const batch = orderPageResult(snapshot.docs,page);
      setItems({
        orders:batch.visible.map(doc=>({...doc.data(),id:doc.id} as Order)),
        previous:batch.previous,next:batch.next,
      });
      setError(false);
    },()=>setError(true));
  },[uid,tab,after,before,attempt]);

  return (
    <section aria-label="Daftar pesanan" className="space-y-3 p-4">
      {error && <div role="alert">
        <p>Pesanan belum bisa dimuat.</p>
        <button type="button" className="underline" onClick={()=>{setError(false);setItems(undefined);setAttempt(value=>value+1);}}>Coba lagi</button>
      </div>}
      {!error && !items && <p role="status">Memuat pesanan…</p>}
      {!error && items?.orders.length===0 && (
        <div>
          <p className="text-sm text-neutral-500">{after || before ? 'Tidak ada pesanan di halaman ini.' : 'Belum ada pesanan di filter ini.'}</p>
          {(after || before) && <OrderPageLink href={pageLink(tab)}>Halaman pertama</OrderPageLink>}
        </div>
      )}
      {!error && items?.orders.map(order=>(
        <Link key={order.id} href={`/orders/${encodeURIComponent(order.id)}`} className="block rounded-lg border border-neutral-200 p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium break-all">{order.id}</span>
            <span className="text-neutral-500">{tab==='returns' && order.return_request ? returnLabels[order.return_request.status] : STATUS_LABEL[order.status]}</span>
          </div>
          <p className="text-neutral-500">{order.items?.length??0} produk · {formatRupiah(order.financials?.total??0)}</p>
        </Link>
      ))}
      {!error && items && (items.previous || items.next) && (
        <nav aria-label="Halaman pesanan" className="flex gap-4">
          {items.previous && <OrderPageLink rel="prev" href={pageLink(tab,['before',items.previous])}>Sebelumnya</OrderPageLink>}
          {items.next && <OrderPageLink rel="next" href={pageLink(tab,['after',items.next])}>Berikutnya</OrderPageLink>}
        </nav>
      )}
    </section>
  );
}

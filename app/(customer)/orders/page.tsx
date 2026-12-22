'use client';

import { Suspense, useEffect, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { collection, onSnapshot, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { prepareOrderPage, orderPageResult } from '@/lib/data/order-page';
import type { Order } from '@/lib/types/order';
import { returnLabels } from '@/lib/types/returns';
import { Tabs } from '@/components/ui/Tabs';
import { formatRupiah } from '@/lib/format';
import { formatDeadline } from '@/lib/payment/channels';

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
  { value: 'preparing', label: 'Dikemas' },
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

/** "Bayar sebelum 22 Des 2026, 21:03" under an unpaid order, like Shopee. */
function PayBefore({ order }: { order: Order }) {
  const due = formatDeadline(order.payment?.instructions?.expiry_time ?? order.reservation_expires_at);
  return due ? <p className="text-xs text-neutral-500">Bayar sebelum {due} WIB</p> : null;
}

export default function MyOrdersPage() {
  return <Suspense fallback={<p role="status" className="p-4">Memuat pesanan…</p>}><MyOrders/></Suspense>;
}

function MyOrders() {
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  // Midtrans sends the buyer back here with ?order_id=…; open that order.
  const returned = params.get('order_id');
  const returnedOrder = returned && /^[A-Za-z0-9_-]{1,128}$/.test(returned) ? returned : null;
  useEffect(() => {
    if (returnedOrder) router.replace(`/orders/${encodeURIComponent(returnedOrder)}`);
  }, [returnedOrder, router]);
  const requested = params.get('tab');
  const tab = TABS.some(item=>item.value===requested) ? requested! : 'all';
  const after = params.get('after');
  const before = params.get('before');

  if (loading || returnedOrder) return <p role="status" className="p-4">Memuat pesanan…</p>;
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
    if(tab==='returns') filters.push(where('return_request.status','in',Object.keys(returnLabels)));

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
      {!error && items?.orders.map(order=>{
        const first = order.items?.[0];
        const more = (order.items?.length ?? 0) - 1;
        const units = order.items?.reduce((sum,item)=>sum+item.quantity,0) ?? 0;
        const unpaid = order.payment?.status==='pending' && order.status==='awaiting_payment';
        return (
          <div key={order.id} className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
          <Link href={`/orders/${encodeURIComponent(order.id)}`} className="block space-y-2">
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <span className="break-all text-neutral-500">{order.id}</span>
              <span className="font-semibold text-neutral-900">{tab==='returns' && order.return_request ? returnLabels[order.return_request.status] : order.payment?.method==='cod' && order.status==='paid' ? 'Sedang Dikemas' : STATUS_LABEL[order.status]}</span>
            </div>
            {first && (
              <div className="flex gap-3">
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded bg-neutral-100">
                  {first.image && <Image src={first.image} alt={first.name} fill sizes="64px" className="object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-neutral-900">{first.name}</p>
                  <p className="text-xs text-neutral-500">{[first.color, first.size].filter(Boolean).join(', ')} · x{first.quantity}</p>
                  {more > 0 && <p className="text-xs text-neutral-500">+{more} produk lainnya</p>}
                </div>
              </div>
            )}
          </Link>
            <div className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2">
              <span className="text-neutral-600">{units} produk · Total <span className="font-semibold text-neutral-900">{formatRupiah(order.financials?.total??0)}</span>{order.payment?.method==='cod' && ' · COD'}</span>
              {unpaid && <Link href={`/orders/${encodeURIComponent(order.id)}/pay`} className="shrink-0 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white">Bayar Sekarang</Link>}
            </div>
            {unpaid && <PayBefore order={order} />}
          </div>
        );
      })}
      {!error && items && (items.previous || items.next) && (
        <nav aria-label="Halaman pesanan" className="flex gap-4">
          {items.previous && <OrderPageLink rel="prev" href={pageLink(tab,['before',items.previous])}>Sebelumnya</OrderPageLink>}
          {items.next && <OrderPageLink rel="next" href={pageLink(tab,['after',items.next])}>Berikutnya</OrderPageLink>}
        </nav>
      )}
    </section>
  );
}

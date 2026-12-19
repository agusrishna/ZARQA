'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';
import type { Order } from '@/lib/types/order';

type Paper = 'a4' | '8x10cm' | '10x15cm';
type LabelResult = {mode?: 'pdf'|'preview'; status?: string; jobId?: string; url?: string; partial?: boolean; count?: number; total?: number};
const singleLabel = httpsCallable<{orderId:string; paperSize:Paper}, LabelResult>(functions, functionName('biteship_shipping_label'));
const bulkLabel = httpsCallable<
  {action:'start'; orderIds:string[]; paperSize:Paper} | {action:'check'; orderIds:string[]; jobId:string},
  LabelResult
>(functions, functionName('biteship_bulk_labels'));

function printable(order: Order) {
  return order.payment?.status==='paid' && order.status!=='cancelled'
    && Boolean(order.shipping?.waybill_number?.trim())
    && ['ready_to_ship','picked_up','in_transit','delivered'].includes(order.shipping.status)
    && order.shipping.provider_status!=='return_in_transit';
}

export default function PrintAwbPage() {
  return <Suspense fallback={<p role="status">Memuat label…</p>}><PrintAwbPageInner/></Suspense>;
}

function PrintAwbPageInner() {
  const selection = useSearchParams().get('ids') ?? '';
  return <SelectedLabels key={selection} selection={selection}/>;
}

function SelectedLabels({selection}: {selection:string}) {
  const params = useSearchParams();
  const router = useRouter();
  const job = params.get('job') ?? '';
  const paper = params.get('paper') ?? '10x15cm';
  const [orders,setOrders] = useState<Order[]>();
  const [error,setError] = useState('');
  const [result,setResult] = useState<LabelResult>();
  const [busy,setBusy] = useState(false);

  const ids = useMemo(()=>{
    const raw=selection.split(',').filter(Boolean);
    if(raw.length===0 || raw.length>20 || raw.some(id=>!(/^[A-Za-z0-9_-]{1,128}$/).test(id)))return null;
    return [...new Set(raw)];
  },[selection]);
  useEffect(()=>{
    if(!ids)return;
    let active=true;
    Promise.all(ids.map(id=>getDoc(doc(db,'orders',id)))).then(snapshots=>{
      if(active)setOrders(snapshots.filter(snapshot=>snapshot.exists())
        .map(snapshot=>({...snapshot.data(),id:snapshot.id} as Order)).filter(printable));
    }).catch(()=>{if(active)setError('Data label belum bisa dimuat.');});
    return ()=>{active=false;};
  },[ids]);

  const eligible=orders?.map(order=>order.id) ?? [];
  const linked=orders?.every(order=>Boolean(order.shipping.biteship_order_id)) ?? false;
  async function requestLabel(event: FormEvent<HTMLFormElement>, check=false) {
    event.preventDefault();
    if(busy || !eligible.length)return;
    const chosen = String(new FormData(event.currentTarget).get('paperSize') ?? paper) as Paper;
    setBusy(true);
    setError('');
    setResult(undefined);
    try{
      const {data} = check
        ? await bulkLabel({action:'check',orderIds:eligible,jobId:job})
        : eligible.length===1
          ? await singleLabel({orderId:eligible[0],paperSize:chosen})
          : await bulkLabel({action:'start',orderIds:eligible,paperSize:chosen});
      setResult(data);
      if(data.jobId && data.jobId!==job){
        const next=new URLSearchParams({ids:selection,job:data.jobId,paper:chosen});
        router.replace('/seller/orders/print-awb?'+next.toString());
      }
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Label resmi belum tersedia.');
    }finally{setBusy(false);}
  }

  const statusMessages: Record<string,string> = {
    requesting:'PDF sedang disiapkan.',pending:'PDF sedang disiapkan.',processing:'PDF sedang diproses.',
    wait:'Tunggu 10 detik sebelum mengecek kembali.',
    missing:'Job tidak ditemukan untuk pilihan ini.',changed:'Data kiriman berubah. Periksa dashboard Biteship.',
    ineligible:'Pilihan belum memenuhi syarat PDF gabungan.',failed:'Kurir gagal menyiapkan PDF gabungan.',
    preview:'Simulasi PDF gabungan selesai.',
  };
  return (
    <section className="mx-auto max-w-3xl space-y-4 p-4 print:p-0">
      <div className="grid gap-2 print:hidden">
        <Link href="/seller/orders" className="underline">Kembali ke pesanan</Link>
        <h1 className="text-lg font-semibold">Label pengiriman</h1>
        {!ids && <p role="alert">Pilih 1 sampai 20 pesanan yang valid.</p>}
        {error && <p role="alert">{error}</p>}
        {ids && !orders && !error && <p role="status">Memuat label…</p>}
        {orders && !orders.length && !error && <p>Belum ada label yang siap dicetak.</p>}
        {!!orders?.length && <>
          <p>{orders.length} pesanan siap dicetak. Pratinjau untuk pemeriksaan internal.</p>
          {linked && <form onSubmit={requestLabel} className="flex flex-wrap items-end gap-2">
            <label>Ukuran kertas<select key={paper} name="paperSize" defaultValue={paper} className="block rounded border p-2">
              <option value="10x15cm">10 × 15 cm</option><option value="8x10cm">8 × 10 cm</option><option value="a4">A4</option>
            </select></label>
            <button disabled={busy}>{eligible.length===1?'Siapkan PDF resmi':'Siapkan PDF resmi gabungan'}</button>
          </form>}
          {/^[0-9a-f]{64}$/.test(job) && eligible.length>1 && <form onSubmit={event=>requestLabel(event,true)}>
            <button disabled={busy}>Cek PDF gabungan</button>
          </form>}
          {result?.mode==='preview' && <p role="status">Kiriman ini memakai label simulasi.</p>}
          {result?.status && statusMessages[result.status] && <p role="status">{statusMessages[result.status]}</p>}
          {result?.partial && <p role="status">{result.count} dari {result.total} label siap. Periksa sisanya.</p>}
          {result?.url?.startsWith('https://') && <a href={result.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">Buka PDF resmi</a>}
          <button onClick={()=>window.print()} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">Cetak pratinjau</button>
        </>}
      </div>
      <div className="space-y-4 print:space-y-0">
        {orders?.map(order=>(
          <article key={order.id} className="break-inside-avoid rounded border-2 p-4 text-sm print:break-after-page print:last:break-after-auto">
            <p>ZARQA · Pratinjau internal</p>
            <p className="font-mono text-lg font-bold">{order.shipping.waybill_number}</p>
            <p>{order.shipping.courier} {order.shipping.courier_service}</p>
            <p>{order.shipping.customer_name} · {order.shipping.phone}</p>
            <p>{[
              order.shipping.address?.detail, order.shipping.address?.district, order.shipping.address?.city,
              order.shipping.address?.province, order.shipping.address?.postalCode,
            ].filter(Boolean).join(', ')}</p>
            <p>Pesanan {order.id}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

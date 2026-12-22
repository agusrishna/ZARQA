'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';
import { Card } from '@/components/seller/SellerUi';
import { LabelPreview, LabelSettings } from '@/components/seller/LabelSettings';
import { canShip } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';
import {
  buildResiDocument, paperLabel, type ResiDesign,
} from '@/lib/seller/resiLabel';
import { printLabels, printPickingList } from '@/lib/seller/printDocuments';
import { ZARQA_WATERMARK, loadResiDesign, orderToResiView, saveResiDesign, type ResiSender } from '@/lib/seller/orderResiLabel';

type Paper = 'a4' | '8x10cm' | '10x15cm';
type LabelResult = {mode?: 'pdf'|'preview'; status?: string; jobId?: string; url?: string; partial?: boolean; count?: number; total?: number};
const singleLabel = httpsCallable<{orderId:string; paperSize:Paper}, LabelResult>(functions, functionName('biteship_shipping_label'));
const bulkLabel = httpsCallable<
  {action:'start'; orderIds:string[]; paperSize:Paper} | {action:'check'; orderIds:string[]; jobId:string},
  LabelResult
>(functions, functionName('biteship_bulk_labels'));

function printable(order: Order) {
  return canShip(order)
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
  const [sender,setSender] = useState<ResiSender|null>(null);
  const [design,setDesign] = useState<ResiDesign>(()=>loadResiDesign(typeof window==='undefined'?undefined:window.localStorage));
  const [preview,setPreview] = useState('');
  const [printError,setPrintError] = useState('');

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

  useEffect(()=>{
    let active=true;
    // The warehouse line is optional: a label still prints without it.
    getDoc(doc(db,'zarqa_settings','shipping')).then(snap=>{if(active)setSender((snap.data() as ResiSender|undefined) ?? null);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!orders?.length)return;
    let active=true;
    buildResiDocument(orders.map(order=>orderToResiView(order,sender)),design,{origin:window.location.origin,title:'Pratinjau resi ZARQA',watermark:ZARQA_WATERMARK})
      .then(html=>{if(active)setPreview(html);},()=>{if(active)setPrintError('Pratinjau resi belum bisa dibuat.');});
    return ()=>{active=false;};
  },[orders,sender,design]);
  function changeDesign(patch: Partial<ResiDesign>){
    const next={...design,...patch};
    setDesign(next);
    saveResiDesign(window.localStorage,next);
  }
  async function printZarqaLabels(){
    setPrintError('');
    setPrintError(await printLabels(orders ?? [],sender,design));
  }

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
    <section className="mx-auto max-w-3xl space-y-4 print:p-0">
      <div className="grid grid-cols-1 gap-2 print:hidden">
        <Link href="/seller/orders" className="underline">Kembali ke pesanan</Link>
        <h1 className="text-lg font-semibold max-lg:sr-only">Label pengiriman</h1>
        {!ids && <p role="alert">Pilih 1 sampai 20 pesanan yang valid.</p>}
        {error && <p role="alert">{error}</p>}
        {ids && !orders && !error && <p role="status">Memuat label…</p>}
        {orders && !orders.length && !error && <p>Belum ada label yang siap dicetak.</p>}
        {!!orders?.length && <>
          <p>{orders.length} pesanan siap dicetak.</p>
          <Card label="Cetak resi ZARQA">
            <LabelSettings design={design} onChange={changeDesign}/>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={printZarqaLabels} className="min-h-12 flex-1 rounded-md bg-accent px-4 text-sm font-semibold text-white">Cetak resi {paperLabel(design)}</button>
              <button onClick={()=>setPrintError(printPickingList(orders))} className="min-h-12 flex-1 rounded-md border border-accent px-4 text-sm font-semibold text-accent">Picking list A4</button>
            </div>
            {printError && <p role="alert" className="mt-2 text-sm text-red-700">{printError}</p>}
          </Card>
          {preview && <Card label="Pratinjau resi"><LabelPreview html={preview} design={design}/></Card>}
          <Card label="PDF resmi dari kurir" className="grid gap-2 text-sm">
            <h2 className="font-medium text-neutral-900">PDF resmi dari kurir</h2>
            {!linked && <p className="text-neutral-600">Belum tersedia untuk pesanan ini.</p>}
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
          </Card>
        </>}
      </div>
    </section>
  );
}

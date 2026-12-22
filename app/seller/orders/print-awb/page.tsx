'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';
import type { Order } from '@/lib/types/order';
import {
  RESI_PAPER_SIZES, RESI_TEMPLATES, buildResiDocument, openResiPrintWindow, paperMm, writeResiPrintWindow, type ResiDesign,
} from '@/lib/seller/resiLabel';
import { ZARQA_WATERMARK, loadResiDesign, orderToResiView, saveResiDesign, type ResiSender } from '@/lib/seller/orderResiLabel';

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
    if(!orders?.length)return;
    setPrintError('');
    // Opened inside the click so popup blockers allow it.
    const win=openResiPrintWindow();
    if(!win){setPrintError('Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.');return;}
    try{
      const html=await buildResiDocument(orders.map(order=>orderToResiView(order,sender)),design,
        {origin:window.location.origin,autoPrint:true,printedAt:new Date(),title:'Resi ZARQA',watermark:ZARQA_WATERMARK});
      writeResiPrintWindow(win,html);
    }catch{
      win.close();
      setPrintError('Resi belum bisa dicetak. Coba lagi.');
    }
  }
  const sheet=paperMm(design);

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
        <h1 className="text-lg font-semibold max-lg:sr-only">Label pengiriman</h1>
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
          <div className="grid gap-2 rounded border p-3">
            <p className="font-medium">Resi ZARQA (desain Order List)</p>
            <div className="flex flex-wrap gap-3 text-sm">
              <label>Template<select value={design.template} onChange={event=>changeDesign({template:event.target.value as ResiDesign['template']})} className="block rounded border p-2">
                {RESI_TEMPLATES.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
              </select></label>
              <label>Isi paket<select value={design.posisiIsi} onChange={event=>changeDesign({posisiIsi:event.target.value as ResiDesign['posisiIsi']})} className="block rounded border p-2">
                <option value="atas">Di atas penerima</option><option value="bawah">Di bawah penerima</option>
              </select></label>
              <label className="flex items-end gap-1"><input type="checkbox" checked={design.showWatermark} onChange={event=>changeDesign({showWatermark:event.target.checked})}/>Watermark ZARQA</label>
              <label>Kertas<select value={design.ukuran} onChange={event=>changeDesign({ukuran:event.target.value as ResiDesign['ukuran']})} className="block rounded border p-2">
                {RESI_PAPER_SIZES.filter(p=>p.id!=='custom').map(p=>(<option key={p.id} value={p.id}>{p.label} mm</option>))}
              </select></label>
            </div>
            <button onClick={printZarqaLabels} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">Cetak resi ZARQA</button>
            {printError && <p role="alert">{printError}</p>}
          </div>
        </>}
      </div>
      {preview && <iframe title="Pratinjau resi ZARQA" srcDoc={preview} className="w-full rounded border bg-white print:hidden"
        style={{height:`calc(${sheet.h}mm * ${Math.min(orders?.length ?? 1,3)} + 24px)`,maxWidth:`calc(${sheet.w}mm + 24px)`}}/>}
    </section>
  );
}

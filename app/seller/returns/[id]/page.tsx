'use client';

import Link from 'next/link';
import { use, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useRole } from '@/lib/auth/useRole';
import { db } from '@/lib/firebase/client';
import { formatRupiah } from '@/lib/format';
import { advanceReturn, recordReturnInventory, resolveReturn, reviewReturn } from '@/lib/functions/returns';
import type { Order } from '@/lib/types/order';
import { returnLabels, type StaffReturn } from '@/lib/types/returns';

const inputClass = 'block w-full rounded border border-neutral-300 p-2';
const read = (data: FormData, name: string) => String(data.get(name) ?? '');

function Operation({ children, label, submit }: {
  children?: ReactNode;
  label: string;
  submit: (data: FormData) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await submit(new FormData(event.currentTarget));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Perubahan belum tersimpan.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="grid gap-2 rounded border bg-white p-3" onSubmit={handle}>
    {children}
    <button disabled={busy} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">{label}</button>
    {error && <p role="alert" className="text-red-800">{error}</p>}
  </form>;
}

function Note({label}: {label: string}) {
  return <label>{label}<textarea name="note" required maxLength={1000} rows={3} className={inputClass}/></label>;
}

export default function ReturnDetail({params}: {params: Promise<{id:string}>}) {
  const {id} = use(params);
  const {hasRole} = useRole();
  const canReview = hasRole('returns_manager');
  const canHandleParcel = hasRole('returns_manager', 'warehouse_manager', 'warehouse_staff');
  const canStock = hasRole('returns_manager', 'warehouse_manager');
  const [request,setRequest] = useState<StaffReturn | null>();
  const [order,setOrder] = useState<Order>();
  const [draft,setDraft] = useState<{amount:number; revision:number; note:string}>();
  const [error,setError] = useState('');
  const status = request?.status;
  const inspected = status === 'inspected' || status === 'inspection_review';
  const canRecord = !request?.stock_disposition &&
    (inspected || status === 'refund_drafted' || status === 'closed_no_refund');

  useEffect(()=>onSnapshot(doc(db,'return_requests',id),snapshot=>{
    setRequest(snapshot.exists() ? snapshot.data() as StaffReturn : null);
  },()=>setError('Pengajuan retur belum dapat dimuat.')),[id]);
  useEffect(()=>{
    if (!(canReview || canStock) || (!inspected && !canRecord)) return;
    return onSnapshot(doc(db,'orders',id),snapshot=>setOrder(snapshot.data() as Order | undefined),
      ()=>setError('Data pesanan belum dapat dimuat.'));
  },[id,canReview,canStock,inspected,canRecord]);
  useEffect(()=>{
    if (!canReview || status!=='refund_drafted') return;
    return onSnapshot(doc(db,'return_requests',id,'internal','refund_draft'),snapshot=>
      setDraft(snapshot.data() as typeof draft),()=>setError('Draf belum dapat dimuat.'));
  },[id,canReview,status]);

  const orderId = id;
  const total = order?.payment.status === 'paid' ? order.financials.total : 0;

  return <section className="mx-auto grid grid-cols-1 max-w-2xl gap-4">
    <Link href="/seller/returns" className="underline">Kembali ke antrean retur</Link>
    <h1 className="text-xl font-semibold max-lg:sr-only">Pengajuan retur</h1>
    {error && <p role="alert">{error}</p>}
    {request === undefined && !error && <p role="status">Memuat pengajuan…</p>}
    {request === null && <p>Pengajuan tidak ditemukan.</p>}
    {request && <article className="grid gap-2 rounded border bg-white p-3">
      <p className="break-all">{id}</p>
      <p role="status" className="font-semibold">{returnLabels[request.status]}</p>
      {[request.reason,request.decision_note,request.inspection_note,request.resolution_note].filter(Boolean)
        .map((note,index)=><p key={index} className="whitespace-pre-wrap break-words">{note}</p>)}
      {request.return_shipping && <p>{request.return_shipping.courier} · Resi {request.return_shipping.waybill}</p>}
      {request.stock_disposition && <p>{request.stock_disposition==='restocked' ? 'Barang sudah dikembalikan ke stok.' : 'Barang tidak masuk kembali ke stok.'}</p>}
    </article>}
    {status==='submitted' && (canReview ? (
      <Operation label="Simpan keputusan" submit={data=>reviewReturn({
        orderId,decision:read(data,'decision') as 'approved'|'declined',decisionNote:read(data,'note'),
      })}>
        <label>Keputusan<select name="decision" required defaultValue="" className={inputClass}>
          <option value="">Pilih keputusan</option><option value="approved">Setujui pengajuan</option><option value="declined">Tolak pengajuan</option>
        </select></label>
        <Note label="Pesan untuk pembeli"/>
      </Operation>
    ) : <p>Menunggu keputusan admin retur.</p>)}
    {status==='return_shipped' && canHandleParcel && <Operation label="Catat paket retur diterima" submit={()=>advanceReturn({orderId,action:'receive'})}/>}
    {status==='received' && canHandleParcel && <Operation label="Simpan hasil pemeriksaan" submit={data=>advanceReturn({
      orderId,action:'inspect',result:read(data,'result') as 'checked'|'needs_review',inspectionNote:read(data,'note'),
    })}>
      <label>Hasil pemeriksaan<select name="result" required defaultValue="" className={inputClass}>
        <option value="">Pilih hasil</option><option value="checked">Sesuai pengajuan</option><option value="needs_review">Perlu peninjauan owner</option>
      </select></label>
      <Note label="Pesan hasil untuk pembeli"/>
    </Operation>}
    {inspected && canReview && <>
      {total>0 && <Operation label="Simpan draf refund" submit={data=>resolveReturn({
        orderId,action:'draft',amount:Number(read(data,'amount')),note:read(data,'note'),
      })}>
        <p>Batas draf {formatRupiah(total)}. Dana belum dikirim.</p>
        <label>Nominal draf (rupiah)<input type="number" name="amount" min={1} max={total} step={1} required className={inputClass}/></label>
        <Note label="Catatan internal refund"/>
      </Operation>}
      <details><summary>Tutup retur tanpa refund</summary>
        <Operation label="Konfirmasi penutupan retur" submit={data=>resolveReturn({orderId,action:'close',note:read(data,'note')})}>
          <Note label="Alasan penutupan untuk pembeli"/>
        </Operation>
      </details>
    </>}
    {status==='refund_drafted' && canReview && draft && <>
      <p>Draf internal {formatRupiah(draft.amount)} · {draft.note}</p>
      <Operation label="Tarik draf refund" submit={()=>resolveReturn({orderId,action:'withdraw',revision:draft.revision})}/>
    </>}
    {canRecord && canStock && order && <details>
      <summary>Catat keputusan stok</summary>
      <Operation label="Simpan keputusan stok" submit={data=>recordReturnInventory({
        orderId,action:read(data,'disposition') as 'restock'|'no_restock',
        items:order.items.map((_,index)=>({index,quantity:Number(read(data,`quantity_${index}`))})).filter(item=>item.quantity>0),
        note:read(data,'note'),
      })}>
        <label>Keputusan stok<select name="disposition" required defaultValue="" className={inputClass}>
          <option value="">Pilih keputusan</option><option value="restock">Kembalikan barang layak ke stok</option><option value="no_restock">Jangan masukkan ke stok</option>
        </select></label>
        {order.items.map((item,index)=><label key={index}>{item.name} · {item.sku}
          <input type="number" name={`quantity_${index}`} min={0} max={item.quantity} step={1} defaultValue={0} required className={inputClass}/>
        </label>)}
        <Note label="Catatan keputusan stok"/>
      </Operation>
    </details>}
  </section>;
}

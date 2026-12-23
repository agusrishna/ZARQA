'use client';

import Link from 'next/link';
import { use, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useRole } from '@/lib/auth/useRole';
import { db } from '@/lib/firebase/client';
import { formatRupiah } from '@/lib/format';
import { advanceReturn, recordReturnInventory, resolveReturn, reviewReturn } from '@/lib/functions/returns';
import { ChatPhoto } from '@/components/chat/ChatPhotos';
import { RefundPanel } from '@/components/seller/RefundPanel';
import { refundEstimate, returnReason } from '@/lib/returns/claim';
import { formatShippingTime } from '@/lib/shipping/status';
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
  const {hasRole,isOwner} = useRole();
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
    (inspected || status === 'refund_drafted' || status === 'refund_processing' || status === 'refunded' || status === 'closed_no_refund');

  useEffect(()=>onSnapshot(doc(db,'return_requests',id),snapshot=>{
    setRequest(snapshot.exists() ? snapshot.data() as StaffReturn : null);
  },()=>setError('Pengajuan retur belum dapat dimuat.')),[id]);
  useEffect(()=>{
    return onSnapshot(doc(db,'orders',id),snapshot=>setOrder(snapshot.data() as Order | undefined),
      ()=>setError('Data pesanan belum dapat dimuat.'));
  },[id]);
  useEffect(()=>{
    if (!canReview || status!=='refund_drafted') return;
    return onSnapshot(doc(db,'return_requests',id,'internal','refund_draft'),snapshot=>
      setDraft(snapshot.data() as typeof draft),()=>setError('Draf belum dapat dimuat.'));
  },[id,canReview,status]);

  const orderId = id;
  const reason = returnReason(request?.reason_code);
  const suggested = order && request?.items ? refundEstimate(order,request.items,request.reason_code) : 0;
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
      {reason && <p>{reason.label}</p>}
      {order && request.items?.map(({index,quantity})=>order.items[index] && <p key={index} className="text-sm text-neutral-700">{order.items[index].name} · {order.items[index].sku} · {quantity} pcs</p>)}
      {request.photos?.length ? <div className="flex flex-wrap gap-2">{request.photos.map(path=><ChatPhoto key={path} path={path}/>)}</div> : null}
      {request.refund_amount ? <p>Refund disetujui {formatRupiah(request.refund_amount)}</p> : null}
      {status==='submitted' && request.respond_due_at && <p className="text-sm text-amber-900">Tanpa keputusan sampai {formatShippingTime(request.respond_due_at)}, pengajuan disetujui otomatis.</p>}
      {status==='received' && request.inspect_due_at && <p className="text-sm text-amber-900">Tanpa hasil pemeriksaan sampai {formatShippingTime(request.inspect_due_at)}, refund diproses otomatis.</p>}
      {request.offer && <p className="text-sm">Tawaran {formatRupiah(request.offer.amount)}{request.offer.accepted ? ' diterima pembeli' : request.offer.declined ? ' tidak diterima' : ''}</p>}
      {request.appeal && <p className="whitespace-pre-wrap break-words text-sm">Banding pembeli: {request.appeal.note}{request.appeal.result && ` · ${request.appeal.result==='granted' ? 'Diterima' : 'Ditolak'}: ${request.appeal.answer}`}</p>}
      {request.appeal_photos?.length ? <div className="flex flex-wrap gap-2">{request.appeal_photos.map(path=><ChatPhoto key={path} path={path}/>)}</div> : null}
      {[request.reason,request.decision_note,request.inspection_note,request.resolution_note].filter(Boolean)
        .map((note,index)=><p key={index} className="whitespace-pre-wrap break-words">{note}</p>)}
      {request.return_shipping && <p>{request.return_shipping.courier} · Resi {request.return_shipping.waybill}</p>}
      {request.stock_disposition && <p>{request.stock_disposition==='restocked' ? 'Barang sudah dikembalikan ke stok.' : 'Barang tidak masuk kembali ke stok.'}</p>}
    </article>}
    {order && <RefundPanel order={order}/>}
    {status==='submitted' && (canReview ? (
      <Operation label="Simpan keputusan" submit={data=>reviewReturn({
        orderId,decision:read(data,'decision') as 'approved'|'declined'|'offered',decisionNote:read(data,'note'),
        ...(suggested>0 && read(data,'decision')!=='declined' ? {amount:Number(read(data,'amount'))} : {}),
      })}>
        <label>Keputusan<select name="decision" required defaultValue="" className={inputClass}>
          <option value="">Pilih keputusan</option><option value="approved">Setujui pengajuan</option>{suggested>1 && !request?.offer && <option value="offered">Tawarkan refund sebagian</option>}<option value="declined">Tolak pengajuan</option>
        </select></label>
        {suggested>0 && <label>Nominal refund kalau disetujui atau ditawarkan (rupiah)<input key={suggested} type="number" name="amount" min={1} max={total} step={1} required defaultValue={suggested} className={inputClass}/>
          <span className="text-xs text-neutral-600">{reason?.refundOnly ? 'Barang tidak dikirim balik. Refund langsung diproses setelah disetujui.' : 'Refund diproses setelah barang diterima dan dinyatakan sesuai.'} Untuk tawaran, isi nominal yang lebih kecil; pembeli tidak mengirim barang.</span></label>}
        <Note label="Pesan untuk pembeli"/>
      </Operation>
    ) : <p>Menunggu keputusan admin retur.</p>)}
    {status==='offered' && <p role="note" className="rounded border bg-white p-3 text-sm">Menunggu pembeli menjawab tawaran {request?.offer && formatRupiah(request.offer.amount)}{request?.offer_due_at ? `, paling lambat ${formatShippingTime(request.offer_due_at)}` : ''}.</p>}
    {status==='appealed' && (isOwner ? <>
      <Operation label="Terima banding" submit={data=>resolveReturn({orderId,action:'appeal_grant',amount:Number(read(data,'amount')),note:read(data,'note')})}>
        <label>Nominal refund (rupiah)<input key={suggested} type="number" name="amount" min={1} max={total} step={1} required defaultValue={request?.refund_amount ?? (suggested || total)} className={inputClass}/></label>
        <Note label="Pesan untuk pembeli"/>
      </Operation>
      <details><summary>Tolak banding</summary>
        <Operation label="Konfirmasi tolak banding" submit={data=>resolveReturn({orderId,action:'appeal_reject',note:read(data,'note')})}><Note label="Alasan untuk pembeli"/></Operation>
      </details>
    </> : <p>Menunggu keputusan owner atas banding pembeli.</p>)}
    {status==='approved' && <p role="note" className="rounded border bg-white p-3 text-sm">
      Menunggu pembeli mengirim barangnya. Pembeli mengisi kurir dan nomor resi di rincian pesanannya, lalu tombol penerimaan paket muncul di sini.
    </p>}
    {status==='return_shipped' && canHandleParcel && <Operation label="Catat paket retur diterima" submit={()=>advanceReturn({orderId,action:'receive'})}/>}
    {status==='received' && canHandleParcel && <Operation label="Simpan hasil pemeriksaan" submit={data=>advanceReturn({
      orderId,action:'inspect',result:read(data,'result') as 'checked'|'needs_review',inspectionNote:read(data,'note'),
    })}>
      <label>Hasil pemeriksaan<select name="result" required defaultValue="" className={inputClass}>
        <option value="">Pilih hasil</option><option value="checked">Sesuai pengajuan</option><option value="needs_review">Perlu peninjauan owner</option>
      </select></label>
      {request?.refund_amount ? <p>Pilih Sesuai pengajuan untuk langsung memproses refund {formatRupiah(request.refund_amount)}.</p> : null}
      <Note label="Pesan hasil untuk pembeli"/>
    </Operation>}
    {inspected && canReview && <>
      {total>0 && <Operation label="Proses refund" submit={data=>resolveReturn({
        orderId,action:'refund',amount:Number(read(data,'amount')),note:read(data,'note'),
      })}>
        <p>Paling banyak {formatRupiah(total)}. Refund langsung diproses ke pembeli.</p>
        <label>Nominal refund (rupiah)<input type="number" defaultValue={request?.refund_amount} name="amount" min={1} max={total} step={1} required className={inputClass}/></label>
        <Note label="Catatan refund untuk pembeli"/>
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
        items:order.items.map((_,index)=>({index,quantity:Number(data.get(`quantity_${index}`) ?? 0)})).filter(item=>item.quantity>0),
        note:read(data,'note'),
      })}>
        <label>Keputusan stok<select name="disposition" required defaultValue="" className={inputClass}>
          <option value="">Pilih keputusan</option><option value="restock">Kembalikan barang layak ke stok</option><option value="no_restock">Jangan masukkan ke stok</option>
        </select></label>
        {order.items.map((item,index)=>({item,index,returned:request?.items?.length ? request.items.find(line=>line.index===index)?.quantity ?? 0 : item.quantity})).filter(line=>line.returned>0).map(({item,index,returned})=><label key={index}>{item.name} · {item.sku} · diretur {returned}
          <input type="number" name={`quantity_${index}`} min={0} max={returned} step={1} defaultValue={0} required className={inputClass}/>
        </label>)}
        <Note label="Catatan keputusan stok"/>
      </Operation>
    </details>}
  </section>;
}

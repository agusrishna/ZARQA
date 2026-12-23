'use client';

import { useState, type FormEvent } from 'react';
import { ReturnForm } from '@/components/customer/ReturnForm';
import { uploadReturnPhoto, useReturnSettings } from '@/lib/data/returns';
import { preparePhoto } from '@/lib/photos/prepare';
import { formatRupiah } from '@/lib/format';
import { APPEAL_DAYS, MAX_RETURN_PHOTOS, returnDeadline, returnReason } from '@/lib/returns/claim';
import { formatShippingTime } from '@/lib/shipping/status';
import { advanceReturn } from '@/lib/functions/returns';
import type { Order } from '@/lib/types/order';
import { returnLabels } from '@/lib/types/returns';

export function OrderReturnPanel({ order }: { order: Order }) {
  const summary = order.return_request;
  const settings = useReturnSettings();
  const [opened] = useState(() => Date.now() / 1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canSubmit = order.payment.status === 'paid' && order.status !== 'cancelled' &&
    (order.status === 'completed' || order.shipping.status === 'delivered');
  if (!summary && !canSubmit) return null;
  const deadline = settings ? returnDeadline(order, settings.days) : undefined;
  const late = deadline !== undefined && opened > deadline;

  async function run(step: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await step();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Retur belum dapat disimpan.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => advanceReturn({ orderId: order.id, action: 'ship',
      courier: String(form.get('courier')), waybill: String(form.get('waybill')) }));
  }

  function appeal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const files = (form.getAll('photos') as File[]).filter((file) => file.size > 0).slice(0, MAX_RETURN_PHOTOS);
    void run(async () => {
      const photos: string[] = [];
      for (const file of files) photos.push(await uploadReturnPhoto(order.userId, order.id, await preparePhoto(file)));
      await advanceReturn({ orderId: order.id, action: 'appeal', note: String(form.get('note')), photos });
    });
  }

  return (
    <section aria-label="Retur pesanan" className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <h2 className="font-semibold">Retur</h2>
      {summary ? (
        <>
          <p role="status" className="font-medium">{returnLabels[summary.status]}</p>
          {summary.reason_code && <p className="text-neutral-600">{returnReason(summary.reason_code)?.label}</p>}
          {summary.refund_amount && !order.refund ? <p>Refund yang disetujui: {formatRupiah(summary.refund_amount)}</p> : null}
          {summary.decision_note && <p className="whitespace-pre-wrap">{summary.decision_note}</p>}
          {summary.return_shipping && <p>{summary.return_shipping.courier} · Resi {summary.return_shipping.waybill}</p>}
          {summary.inspection_note && <p className="whitespace-pre-wrap">{summary.inspection_note}</p>}
          {summary.resolution_note && <p className="whitespace-pre-wrap">{summary.resolution_note}</p>}
          {summary.offer && (
            <div className="rounded-md bg-neutral-100 p-3">
              <p>Tawaran toko: refund <strong className="text-accent">{formatRupiah(summary.offer.amount)}</strong>, barang tidak perlu dikirim balik.</p>
              <p className="whitespace-pre-wrap text-neutral-700">{summary.offer.note}</p>
              {summary.offer.declined && <p className="text-neutral-600">Tawaran tidak diterima, pengajuan ditinjau lagi.</p>}
              {summary.status === 'offered' && (
                <div className="mt-2 flex gap-2">
                  <button type="button" disabled={busy} onClick={() => { void run(() => advanceReturn({ orderId: order.id, action: 'decline_offer' })); }} className="min-h-11 flex-1 rounded-md border border-neutral-400 bg-white disabled:opacity-50">Tolak tawaran</button>
                  <button type="button" disabled={busy} onClick={() => { void run(() => advanceReturn({ orderId: order.id, action: 'accept_offer' })); }} className="min-h-11 flex-1 rounded-md bg-accent font-medium text-white disabled:opacity-50">Terima tawaran</button>
                </div>
              )}
              {summary.status === 'offered' && <p className="mt-1 text-xs text-neutral-600">Kalau tidak dijawab dalam 2 hari, tawaran batal dan pengajuan ditinjau lagi.</p>}
            </div>
          )}
          {summary.appeal && (
            <div className="rounded-md bg-neutral-100 p-3">
              <p className="whitespace-pre-wrap">Bandingmu: {summary.appeal.note}</p>
              {summary.appeal.result && <p className="whitespace-pre-wrap font-medium">{summary.appeal.result === 'granted' ? 'Banding diterima.' : 'Banding ditolak.'} {summary.appeal.answer}</p>}
            </div>
          )}
          {(summary.status === 'declined' || summary.status === 'closed_no_refund') && !summary.appeal && (
            <details>
              <summary className="cursor-pointer font-medium">Ajukan banding</summary>
              <p className="mt-1 text-xs text-neutral-600">Sekali saja, paling lambat {APPEAL_DAYS} hari setelah keputusan. Owner yang memutuskan.</p>
              <form onSubmit={appeal} className="mt-2 grid gap-2">
                <label>Alasan banding<textarea name="note" required maxLength={1000} rows={3} className="block w-full rounded border p-2" /></label>
                <label>Foto tambahan (opsional)<input name="photos" type="file" accept="image/*" multiple className="block w-full text-sm" /></label>
                <button disabled={busy} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50">{busy ? 'Mengirim…' : 'Kirim banding'}</button>
              </form>
            </details>
          )}
          {summary.status === 'approved' && (
            <form onSubmit={submit} className="grid gap-2">
              <label>Kurir pengembalian<input name="courier" required maxLength={60} className="block w-full rounded border p-2" /></label>
              <label>Nomor resi pengembalian<input name="waybill" required maxLength={128} className="block w-full rounded border p-2" /></label>
              <button disabled={busy} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">Simpan resi pengembalian</button>
            </form>
          )}
        </>
      ) : late ? (
        <p className="text-neutral-600">Batas pengajuan retur sudah lewat pada {formatShippingTime(deadline)}.</p>
      ) : (
        <details>
          <summary className="cursor-pointer font-medium">Ajukan retur</summary>
          {deadline !== undefined && <p className="mt-1 text-xs text-neutral-600">Bisa diajukan sampai {formatShippingTime(deadline)}.</p>}
          <ReturnForm order={order} />
        </details>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </section>
  );
}

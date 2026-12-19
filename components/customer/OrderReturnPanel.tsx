'use client';

import { useState, type FormEvent } from 'react';
import { advanceReturn, submitReturn } from '@/lib/functions/returns';
import type { Order } from '@/lib/types/order';
import { returnLabels } from '@/lib/types/returns';

export function OrderReturnPanel({ order }: { order: Order }) {
  const summary = order.return_request;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canSubmit = order.payment.status === 'paid' && order.status !== 'cancelled' &&
    (order.status === 'completed' || order.shipping.status === 'delivered');
  if (!summary && !canSubmit) return null;

  async function submit(event: FormEvent<HTMLFormElement>, shipping = false) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (shipping) {
        await advanceReturn({ orderId: order.id, action: 'ship',
          courier: String(form.get('courier')), waybill: String(form.get('waybill')) });
      } else {
        await submitReturn({ orderId: order.id, reason: String(form.get('reason')) });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Retur belum dapat disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Retur pesanan" className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <h2 className="font-semibold">Retur</h2>
      {summary ? (
        <>
          <p role="status" className="font-medium">{returnLabels[summary.status]}</p>
          {summary.decision_note && <p className="whitespace-pre-wrap">{summary.decision_note}</p>}
          {summary.return_shipping && <p>{summary.return_shipping.courier} · Resi {summary.return_shipping.waybill}</p>}
          {summary.inspection_note && <p className="whitespace-pre-wrap">{summary.inspection_note}</p>}
          {summary.resolution_note && <p className="whitespace-pre-wrap">{summary.resolution_note}</p>}
          {summary.status === 'approved' && (
            <form onSubmit={event => submit(event, true)} className="grid gap-2">
              <label>Kurir pengembalian<input name="courier" required maxLength={60} className="block w-full rounded border p-2" /></label>
              <label>Nomor resi pengembalian<input name="waybill" required maxLength={128} className="block w-full rounded border p-2" /></label>
              <button disabled={busy} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">Simpan resi pengembalian</button>
            </form>
          )}
        </>
      ) : (
        <details>
          <summary className="cursor-pointer font-medium">Ajukan retur</summary>
          <form onSubmit={event => submit(event)} className="mt-2 grid gap-2">
            <label>Alasan pengajuan<textarea name="reason" required maxLength={1000} rows={4} className="block w-full rounded border p-2" /></label>
            <button disabled={busy} className="justify-self-start rounded bg-neutral-900 px-4 py-2 text-white">Kirim pengajuan retur</button>
          </form>
        </details>
      )}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </section>
  );
}

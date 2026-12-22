'use client';

import { useState, type FormEvent } from 'react';
import { ReturnForm } from '@/components/customer/ReturnForm';
import { useReturnSettings } from '@/lib/data/returns';
import { formatRupiah } from '@/lib/format';
import { returnDeadline, returnReason } from '@/lib/returns/claim';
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await advanceReturn({ orderId: order.id, action: 'ship',
        courier: String(form.get('courier')), waybill: String(form.get('waybill')) });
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
          {summary.reason_code && <p className="text-neutral-600">{returnReason(summary.reason_code)?.label}</p>}
          {summary.refund_amount && !order.refund ? <p>Refund yang disetujui: {formatRupiah(summary.refund_amount)}</p> : null}
          {summary.decision_note && <p className="whitespace-pre-wrap">{summary.decision_note}</p>}
          {summary.return_shipping && <p>{summary.return_shipping.courier} · Resi {summary.return_shipping.waybill}</p>}
          {summary.inspection_note && <p className="whitespace-pre-wrap">{summary.inspection_note}</p>}
          {summary.resolution_note && <p className="whitespace-pre-wrap">{summary.resolution_note}</p>}
          {summary.status === 'approved' && (
            <form onSubmit={event => submit(event)} className="grid gap-2">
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

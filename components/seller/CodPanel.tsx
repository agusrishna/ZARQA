'use client';

import { useState } from 'react';
import { resolveShipmentFollowup } from '@/lib/functions/shipping';
import { formatRupiah } from '@/lib/format';
import { canCancelCod, isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';

/** What the courier collects, and the way out for a COD order the shop will not send. */
export function CodPanel({ order, canAct }: { order: Order; canAct: boolean }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!isCod(order)) return null;
  const { status } = order.payment;

  async function cancel() {
    if (!note.trim()) return setError('Tulis alasan pembatalan dulu.');
    if (!window.confirm('Batalkan pesanan COD ini? Stok, voucher, dan poin dikembalikan. Pembatalan tidak bisa diurungkan.')) return;
    setBusy(true);
    setError('');
    try {
      await resolveShipmentFollowup({ orderId: order.id, action: 'cancel_cod', note: note.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pesanan belum bisa dibatalkan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Bayar di Tempat" className="space-y-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <p className="font-medium text-neutral-900">Bayar di Tempat (COD)</p>
      <p className="text-neutral-700">
        {status === 'paid' ? `Kurir sudah menerima ${formatRupiah(order.financials.total)}. Dananya dicairkan oleh Biteship.`
          : status === 'cod' && order.shipping.status === 'cancelled' ? 'Paket tidak sampai ke pembeli, jadi belum ada uang yang diterima.'
          : status === 'cod' ? `Kurir menagih ${formatRupiah(order.financials.total)} saat paket diterima.`
            : 'Pesanan tidak terkirim, jadi tidak ada uang yang diterima.'}
      </p>
      {canAct && canCancelCod(order) && (
        <details>
          <summary className="cursor-pointer text-red-700">Batalkan pesanan COD</summary>
          <label className="mt-2 block text-xs text-neutral-600">Alasan
            <textarea value={note} rows={2} maxLength={1000} onChange={(event) => { setNote(event.target.value); setError(''); }}
              className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900" />
          </label>
          <button type="button" disabled={busy} onClick={cancel} className="mt-2 min-h-10 rounded-md border border-red-300 px-3 font-medium text-red-700 disabled:opacity-50">
            {busy ? 'Membatalkan…' : 'Batalkan pesanan'}
          </button>
        </details>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </section>
  );
}

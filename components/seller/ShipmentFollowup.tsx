'use client';

import { useState } from 'react';
import { resolveShipmentFollowup } from '@/lib/functions/shipping';
import { isCod } from '@/lib/payment/cod';
import { canRefundShipment, canReshipShipment } from '@/lib/shipping/status';
import type { Order } from '@/lib/types/order';

// Owner decision for a package that will not reach the buyer on its current shipment.
export function ShipmentFollowup({ order }: { order: Order }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reship = canReshipShipment(order);
  if (!canRefundShipment(order)) return null;
  const cod = isCod(order);
  const outcome = cod ? 'Pembeli belum membayar, jadi tidak ada refund.' : 'Pembatalan langsung memproses refund penuh ke pembeli.';

  async function submit(action: 'reship' | 'refund') {
    if (!note.trim()) {
      setError('Tulis catatan tindak lanjut terlebih dahulu.');
      return;
    }
    if (action === 'refund' && !window.confirm(cod
      ? 'Batalkan pesanan COD ini? Pembatalan tidak bisa diurungkan.'
      : 'Batalkan pesanan ini? Pembeli mendapat refund penuh dan pembatalan tidak bisa diurungkan.')) return;
    setBusy(true);
    setError('');
    try {
      await resolveShipmentFollowup({ orderId: order.id, action, note: note.trim() });
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tindak lanjut gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Tindak lanjut pengiriman" className="space-y-2 rounded-lg border border-amber-200 bg-white p-3 text-sm">
      <p className="font-medium">Tindak lanjut pengiriman</p>
      <p className="text-xs text-neutral-600">
        {reship
          ? `Kirim ulang membuka pickup baru untuk alamat yang sama. ${outcome}`
          : `Paket tidak dapat dikirim ulang. ${outcome}`}
      </p>
      <label className="block text-xs text-neutral-600">
        Catatan
        <textarea
          value={note}
          onChange={(event) => { setNote(event.target.value); setError(''); }}
          maxLength={1000}
          rows={2}
          className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900"
        />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {reship && (
          <button type="button" disabled={busy} onClick={() => submit('reship')}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
            Kirim ulang
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => submit('refund')}
          className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 disabled:opacity-50">
          {cod ? 'Batalkan pesanan' : 'Batalkan dan refund'}
        </button>
      </div>
    </section>
  );
}

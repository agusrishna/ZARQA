'use client';

import { useState } from 'react';
import { resolvePaymentReconciliation } from '@/lib/functions/reconciliation';
import type { ReconciliationAction } from '@/lib/types/reconciliation';

// Owner decision on one reconciliation record. Money moves only in the Midtrans dashboard.
export function ReconciliationDecision({
  recordId,
  held,
  onResolved,
}: {
  recordId: string;
  held: boolean;
  onResolved: (action: ReconciliationAction, note: string) => void;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(action: ReconciliationAction) {
    const text = note.trim();
    if (!text) {
      setError('Tulis catatan keputusan terlebih dahulu.');
      return;
    }
    if (
      action === 'release' &&
      !window.confirm('Batalkan pesanan dan lepas stoknya? Pastikan transaksi sudah dibatalkan di dashboard Midtrans.')
    ) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await resolvePaymentReconciliation({ recordId, action, note: text });
      onResolved(action, text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keputusan gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 grid gap-2 border-t border-neutral-100 pt-2">
      <label className="text-xs text-neutral-600">
        Catatan keputusan
        <textarea
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            setError('');
          }}
          maxLength={1000}
          rows={2}
          className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900"
        />
      </label>
      {held && (
        <p className="text-xs text-neutral-600">
          Stok pesanan ini masih ditahan. Batalkan hanya bila pembeli tidak jadi membayar dan transaksinya sudah
          dibatalkan di Midtrans.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => submit('close')}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          Tandai sudah ditangani
        </button>
        {held && (
          <button
            type="button"
            disabled={busy}
            onClick={() => submit('release')}
            className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50"
          >
            Batalkan pesanan &amp; lepas stok
          </button>
        )}
      </div>
    </div>
  );
}

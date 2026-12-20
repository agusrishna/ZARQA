'use client';

import { useState } from 'react';
import { recordReturnedParcelStock } from '@/lib/functions/shipping';
import { canDecideParcelStock } from '@/lib/shipping/status';
import type { Order } from '@/lib/types/order';

// After a shipment was cancelled for refund, staff record which returned units can be sold again.
export function ParcelStock({ order }: { order: Order }) {
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!canDecideParcelStock(order)) return null;

  const selection = Object.entries(counts)
    .map(([index, quantity]) => ({ index: Number(index), quantity }))
    .filter((item) => item.quantity > 0);

  async function submit(action: 'restock' | 'no_restock') {
    if (!note.trim()) return setError('Tulis kondisi paket terlebih dahulu.');
    if (action === 'restock' && selection.length === 0) return setError('Isi jumlah barang yang layak dijual lagi.');
    const units = selection.reduce((sum, item) => sum + item.quantity, 0);
    const question = action === 'restock'
      ? `Kembalikan ${units} barang ke stok? Keputusan ini hanya bisa dicatat sekali.`
      : 'Catat bahwa tidak ada barang yang kembali ke stok? Keputusan ini hanya bisa dicatat sekali.';
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await recordReturnedParcelStock({ orderId: order.id, action, items: action === 'restock' ? selection : [], note: note.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Keputusan stok gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Stok paket kembali" className="space-y-2 rounded-lg border border-amber-200 bg-white p-3 text-sm">
      <p className="font-medium">Paket kembali ke gudang</p>
      <p className="text-xs text-neutral-600">Isi setelah paket diterima dan diperiksa. Barang yang layak jual kembali ke stok varian aslinya.</p>
      <ul className="space-y-1">
        {order.items.map((item, index) => (
          <li key={`${item.sku}-${index}`} className="flex items-center justify-between gap-3">
            <span>{item.name} <span className="text-xs text-neutral-500">{item.sku} · dibeli {item.quantity}</span></span>
            <input type="number" min={0} max={item.quantity} step={1} value={counts[index] ?? 0} disabled={busy}
              aria-label={`Jumlah ${item.name} ${item.sku} yang layak jual`}
              onChange={(event) => { setError(''); setCounts({ ...counts, [index]: Math.max(0, Math.min(item.quantity, Math.floor(Number(event.target.value) || 0))) }); }}
              className="w-16 rounded-md border border-neutral-300 p-1 text-right" />
          </li>
        ))}
      </ul>
      <label className="block text-xs text-neutral-600">
        Kondisi paket
        <textarea value={note} onChange={(event) => { setNote(event.target.value); setError(''); }} maxLength={1000} rows={2}
          className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm text-neutral-900" />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => submit('restock')}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">Kembalikan ke stok</button>
        <button type="button" disabled={busy} onClick={() => submit('no_restock')}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-800 disabled:opacity-50">Tidak ada yang layak jual</button>
      </div>
    </section>
  );
}

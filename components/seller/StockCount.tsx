'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { recordProductStockCount } from '@/lib/functions/stock';
import { previewCount, type CountVariant } from '@/lib/seller/stockCount';

function newCountId() {
  return crypto.randomUUID();
}

// Stock count (stock opname): what is on the shelf becomes the system stock.
// Reads the product live so the form compares against current stock and reservations.
export function StockCount({ productId, onCounted }: { productId: string; onCounted?: () => void }) {
  const [variants, setVariants] = useState<CountVariant[]>();
  const [entered, setEntered] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [countId, setCountId] = useState(newCountId);
  const [state, setState] = useState<{ busy?: boolean; done?: string; error?: string }>({});

  useEffect(() => onSnapshot(doc(db, 'products', productId), (snapshot) => {
    const list = snapshot.get('variants');
    setVariants(Array.isArray(list) ? list.map((v) => ({
      sku: String(v.sku), size: String(v.size ?? ''), color: String(v.color ?? ''),
      stock: Number(v.stock ?? 0), reserved: Number(v.reserved ?? 0),
    })) : []);
  }, () => setState({ error: 'Stok produk belum dapat dimuat.' })), [productId]);

  if (!variants) return null;
  const preview = previewCount(variants, entered);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (preview.error || preview.counts.length === 0) return;
    setState({ busy: true });
    try {
      const result = await recordProductStockCount({ productId, countId, counts: preview.counts, note });
      setEntered({});
      setNote('');
      setCountId(newCountId());
      const moved = result.lines.reduce((sum, line) => sum + line.difference, 0);
      setState({ done: result.lines.length === 0
        ? 'Hitungan dicatat. Semua cocok dengan stok sistem.'
        : `Hitungan dicatat. ${result.lines.length} varian disesuaikan (${moved > 0 ? '+' : ''}${moved} unit).` });
      onCounted?.();
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : 'Hitungan belum dapat dicatat. Coba lagi.';
      setState({ error: message });
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="stock-count" className="space-y-3 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <div>
        <h2 id="stock-count" className="font-semibold text-neutral-900">Stock opname</h2>
        <p className="text-xs text-neutral-600">
          Isi jumlah barang di rak, termasuk yang sudah dipesan tapi belum dikirim. Hitungan menjadi stok sistem dan tercatat di riwayat.
          Kosongkan varian yang tidak dihitung.
        </p>
      </div>
      <table className="w-full">
        <thead>
          <tr className="text-left text-xs text-neutral-600">
            <th className="py-1">Varian</th><th className="py-1 text-right">Sistem</th>
            <th className="py-1 text-right">Dipesan</th><th className="py-1 text-right">Hitungan rak</th>
          </tr>
        </thead>
        <tbody>
          {variants.map((variant) => {
            const change = preview.changes.find((line) => line.sku === variant.sku);
            return (
              <tr key={variant.sku} className="border-t border-neutral-100">
                <td className="py-1.5">{[variant.color, variant.size].filter(Boolean).join(' ') || variant.sku}
                  <span className="ml-1 text-xs text-neutral-500">{variant.sku}</span></td>
                <td className="py-1.5 text-right tabular-nums">{variant.stock}</td>
                <td className="py-1.5 text-right tabular-nums">{variant.reserved}</td>
                <td className="py-1.5 text-right">
                  <input aria-label={`Hitungan ${variant.sku}`} inputMode="numeric" value={entered[variant.sku] ?? ''}
                    onChange={(event) => setEntered({ ...entered, [variant.sku]: event.target.value })}
                    className="w-20 rounded-md border border-neutral-300 px-2 py-1 text-right" />
                  {change && (
                    <span className={`ml-2 text-xs tabular-nums ${change.difference < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                      {change.difference > 0 ? '+' : ''}{change.difference}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <label className="grid gap-1">
        <span className="text-xs text-neutral-600">Catatan (opsional)</span>
        <input value={note} maxLength={200} onChange={(event) => setNote(event.target.value)}
          placeholder="Misalnya: hitung bulanan rak B" className="rounded-md border border-neutral-300 px-2 py-1.5" />
      </label>
      {preview.error && <p role="alert" className="text-xs text-red-700">{preview.error}</p>}
      {state.error && <p role="alert" className="text-xs text-red-700">{state.error}</p>}
      {state.done && <p role="status" className="text-xs text-emerald-700">{state.done}</p>}
      <button type="submit" disabled={state.busy || !!preview.error || preview.counts.length === 0}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-white disabled:opacity-40">
        {state.busy ? 'Mencatat…' : preview.changes.length ? `Catat hitungan (${preview.changes.length} berubah)` : 'Catat hitungan'}
      </button>
    </form>
  );
}

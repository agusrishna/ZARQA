'use client';

import { useState } from 'react';
import { Timestamp, deleteField, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';
import { flashBelowCost } from '@/lib/product/margin';
import { formatWibTime, liveFlash, toMs, validateFlashDraft } from '@/lib/product/flashSale';
import { fromWibInput, toWibInput } from '@/lib/storefront/campaigns';

// The campaign helpers work in seconds.
const inputFromMs = (ms: number) => toWibInput(Math.floor(ms / 1000));
const msFromInput = (value: string) => fromWibInput(value) * 1000;

function newId() {
  return `fs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Owner-only scheduled price. The server applies it at checkout while the
// window is open and the quota lasts.
// hpp: the product's cost (0 when not recorded), for the below-cost warning.
export function FlashSaleEditor({ product, hpp = 0 }: { product: Product; hpp?: number }) {
  const current = product.flashSale;
  const [nowMs] = useState(() => Date.now());
  const [price, setPrice] = useState(current?.price ?? 0);
  const [startsAt, setStartsAt] = useState(inputFromMs(current ? toMs(current.startsAt) ?? nowMs : nowMs));
  const [endsAt, setEndsAt] = useState(inputFromMs(current ? toMs(current.endsAt) ?? nowMs : nowMs + 24 * 3600_000));
  const [quota, setQuota] = useState(current?.quota ?? 10);
  const [sold, setSold] = useState(current?.sold ?? 0);
  const [exists, setExists] = useState(Boolean(current));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const live = current ? liveFlash(product, nowMs) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const draft = { price: Number(price), startsAtMs: msFromInput(startsAt), endsAtMs: msFromInput(endsAt), quota: Number(quota) };
    const problem = validateFlashDraft(draft, product.price);
    if (problem) return setMessage({ ok: false, text: problem });
    if (current && draft.quota < sold) return setMessage({ ok: false, text: `Kuota tidak boleh di bawah ${sold} yang sudah terpakai.` });
    setBusy(true);
    setMessage(null);
    try {
      // Same sale keeps its id and used quota; a new sale starts from zero.
      await updateDoc(doc(db, 'products', product.id), {
        flashSale: {
          id: current?.id ?? newId(),
          price: draft.price,
          startsAt: Timestamp.fromMillis(draft.startsAtMs),
          endsAt: Timestamp.fromMillis(draft.endsAtMs),
          quota: draft.quota,
          sold: current?.sold ?? 0,
        },
      });
      setExists(true);
      setSold(current?.sold ?? 0);
      setMessage({ ok: true, text: 'Flash sale tersimpan.' });
    } catch {
      setMessage({ ok: false, text: 'Flash sale belum tersimpan. Muat ulang lalu coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    try {
      await updateDoc(doc(db, 'products', product.id), { flashSale: deleteField() });
      setExists(false);
      setMessage({ ok: true, text: 'Flash sale dihapus. Harga kembali normal.' });
    } catch {
      setMessage({ ok: false, text: 'Flash sale belum terhapus. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} aria-labelledby="flash-sale" className="max-w-xl space-y-3 rounded-lg border border-neutral-200 bg-white p-3">
      <div>
        <h2 id="flash-sale" className="text-sm font-semibold text-neutral-900">Flash sale</h2>
        <p className="text-xs text-neutral-600">
          Harga khusus dalam jam tertentu (WIB) sampai kuota habis. Setelah itu pembeli membayar harga normal {product.price.toLocaleString('id-ID')}.
          Kuota terpakai saat checkout dan kembali bila pesanan tidak dibayar.
        </p>
        {exists && current && (
          <p className="mt-1 text-xs text-neutral-700">
            {live ? `Sedang berjalan sampai ${formatWibTime(live.endsAtMs)} · sisa ${live.remaining}` : 'Tidak sedang berjalan'} · terpakai {sold}/{current.quota}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <label className="space-y-1"><span className="block text-xs text-neutral-600">Harga flash (Rp)</span>
          <input required type="number" min="1" step="1" value={price || ''} onChange={(e) => setPrice(Number(e.target.value))} className="w-full rounded-md border border-neutral-300 p-2" />
          {flashBelowCost(Number(price), hpp) && <span role="status" className="block text-xs text-amber-800">{flashBelowCost(Number(price), hpp)}</span>}</label>
        <label className="space-y-1"><span className="block text-xs text-neutral-600">Kuota (unit)</span>
          <input required type="number" min="1" step="1" value={quota || ''} onChange={(e) => setQuota(Number(e.target.value))} className="w-full rounded-md border border-neutral-300 p-2" /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-600">Mulai (WIB)</span>
          <input required type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="w-full rounded-md border border-neutral-300 p-2" /></label>
        <label className="space-y-1"><span className="block text-xs text-neutral-600">Selesai (WIB)</span>
          <input required type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="w-full rounded-md border border-neutral-300 p-2" /></label>
      </div>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Simpan flash sale</button>
        {exists && <button type="button" onClick={remove} disabled={busy} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Hapus flash sale</button>}
      </div>
    </form>
  );
}

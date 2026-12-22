'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { FieldRow, FormCard, NumberInput, inlineInput } from '@/components/seller/product/FormUi';
import { ProductPicker } from '@/components/seller/promo/ProductPicker';
import { VariantPriceTable } from '@/components/seller/promo/VariantPriceTable';
import { PromoTakenError, removePromo, savePromo } from '@/lib/data/variantPromo';
import { PROMO_LIMITS, PROMO_NAME_MAX, checkPromo, fillRows, promoRows, promoTaken, type PromoGroup, type PromoKind, type PromoRows } from '@/lib/seller/variantPromo';
import { fromWibInput, toWibInput } from '@/lib/storefront/campaigns';
import type { Product } from '@/lib/types/product';

const toInput = (ms: number) => toWibInput(Math.floor(ms / 1000));

/** Creates or changes one flash sale or shop discount, variant by variant. Owner only. */
export function PromoEditor({ kind, products, group, fixed, onDone }: {
  kind: PromoKind; products: Product[]; group: PromoGroup | null;
  /** Set on a product's own page: the promo starts with this product. */
  fixed?: Product; onDone: (message: string) => void;
}) {
  const limit = PROMO_LIMITS[kind];
  const [now] = useState(() => Date.now());
  const [name, setName] = useState(kind === 'discount' ? group?.name ?? '' : '');
  const [starts, setStarts] = useState(toInput(group?.startsAtMs ?? now));
  const [ends, setEnds] = useState(toInput(group?.endsAtMs ?? now + 86_400_000));
  const [rows, setRows] = useState<PromoRows>(() => Object.fromEntries(
    (group ? group.products : fixed ? [fixed] : []).map((product) => [product.id, promoRows(product, kind, !!group)])));
  const [percent, setPercent] = useState(NaN);
  const [quota, setQuota] = useState(NaN);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [picking, setPicking] = useState(!group && !fixed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const catalog = new Map([...products, ...(group?.products ?? []), ...(fixed ? [fixed] : [])].map((product) => [product.id, product]));
  const ids = Object.keys(rows);
  const idsKey = ids.join(',');
  useEffect(() => {
    let active = true;
    Promise.all((idsKey ? idsKey.split(',') : []).map((id) => getDoc(doc(db, 'products', id, 'costs', 'current'))
      .then((snap) => [id, Number(snap.data()?.base_hpp ?? 0)] as const).catch(() => [id, 0] as const)))
      .then((loaded) => { if (active) setCosts(Object.fromEntries(loaded)); });
    return () => { active = false; };
  }, [idsKey]);

  function toggle(product: Product) {
    setError('');
    setRows((current) => {
      if (!(product.id in current)) return { ...current, [product.id]: promoRows(product, kind) };
      const next = { ...current };
      delete next[product.id];
      return next;
    });
  }

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      onDone(done);
    } catch (cause) {
      setError(cause instanceof PromoTakenError ? cause.message : `${limit.label} belum tersimpan. Periksa koneksi lalu coba lagi.`);
      setBusy(false);
    }
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    const form = { name, startsAtMs: fromWibInput(starts) * 1000, endsAtMs: fromWibInput(ends) * 1000 };
    const problem = checkPromo(kind, form, rows, Object.fromEntries(ids.map((id) => [id, catalog.get(id)?.name ?? 'Produk'])));
    if (problem) { setError(problem); return; }
    void run(() => savePromo(kind, form, rows, group && { id: group.id, productIds: group.products.map((p) => p.id) }), `${limit.label} tersimpan.`);
  }

  function remove() {
    if (!group || !window.confirm(`Hapus ${limit.label.toLowerCase()} ini? Harga semua produknya kembali normal.`)) return;
    void run(() => removePromo(kind, group.id, group.products.map((p) => p.id)), `${limit.label} dihapus. Harga kembali normal.`);
  }

  return (
    <form onSubmit={save} aria-label={limit.label} className="grid grid-cols-1 gap-3">
      <FormCard label="Periode">
        {kind === 'discount' && <FieldRow title="Nama diskon" required detail="Hanya terlihat di Seller Center"><input value={name} maxLength={PROMO_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="Diskon akhir bulan" className={inlineInput} /></FieldRow>}
        <FieldRow title="Mulai (WIB)" required><input type="datetime-local" required value={starts} onChange={(e) => setStarts(e.target.value)} className={inlineInput} /></FieldRow>
        <FieldRow title="Selesai (WIB)" required detail={`Paling lama ${limit.days} hari`}><input type="datetime-local" required value={ends} onChange={(e) => setEnds(e.target.value)} className={inlineInput} /></FieldRow>
      </FormCard>

      {!fixed && (
        <section aria-label="Produk" className="grid gap-3 rounded-xl bg-white p-3">
          <div className="flex items-center justify-between"><h2 className="text-[15px] font-medium text-neutral-900">Produk ({ids.length}/{limit.products})</h2>
            <button type="button" onClick={() => setPicking(!picking)} className="min-h-10 rounded-lg border border-accent px-3 text-sm text-accent">{picking ? 'Tutup daftar' : 'Tambah produk'}</button></div>
          {picking && <ProductPicker products={products} picked={ids} max={limit.products} onToggle={toggle}
            blocked={(product) => (promoTaken(product, kind, group?.id ?? null, now) ? `Sudah ikut ${limit.label.toLowerCase()} lain` : null)} />}
        </section>
      )}

      {ids.length > 0 && (
        <section aria-label="Isi sekaligus" className="flex flex-wrap items-end gap-2 rounded-xl bg-white p-3">
          <p className="w-full text-[15px] font-medium text-neutral-900">Isi sekaligus</p>
          <label className="min-w-0 flex-1 text-xs text-neutral-600">Diskon (%)<NumberInput value={percent} onChange={setPercent} placeholder="10" className="mt-1 min-h-10 w-full rounded border border-neutral-300 px-2 text-base text-neutral-900" /></label>
          {kind === 'flash' && <label className="min-w-0 flex-1 text-xs text-neutral-600">Kuota per varian<NumberInput value={quota} onChange={setQuota} placeholder="5" className="mt-1 min-h-10 w-full rounded border border-neutral-300 px-2 text-base text-neutral-900" /></label>}
          <button type="button" disabled={!(percent > 0 && percent < 100) && !(quota > 0)} onClick={() => setRows((current) => Object.fromEntries(Object.entries(current).map(([id, list]) => [id, fillRows(list, percent, quota)])))}
            className="min-h-10 rounded-lg border border-accent px-3 text-sm text-accent disabled:opacity-40">Terapkan</button>
        </section>
      )}

      {ids.map((id) => {
        const product = catalog.get(id);
        return product && <VariantPriceTable key={id} product={product} rows={rows[id]} quota={kind === 'flash'} hpp={costs[id]}
          onChange={(next) => { setError(''); setRows((current) => ({ ...current, [id]: next })); }} onRemove={fixed ? undefined : () => toggle(product)} />;
      })}

      <p className="px-1 text-xs text-neutral-600">{kind === 'flash'
        ? 'Setiap varian punya kuota sendiri. Kuota terpakai saat checkout dan kembali bila pesanan tidak dibayar. Varian yang dimatikan tetap dijual dengan harga biasa.'
        : 'Varian yang dimatikan tetap dijual dengan harga biasa. Kalau varian yang sama ikut flash sale, harga flash sale yang dipakai.'}</p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex gap-3">
        {group && <button type="button" onClick={remove} disabled={busy} className="min-h-12 flex-1 rounded-lg border border-neutral-300 bg-white text-base text-red-700 disabled:opacity-40">Hapus</button>}
        <button type="submit" disabled={busy} className="min-h-12 flex-1 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40">{busy ? 'Menyimpan…' : 'Simpan'}</button>
      </div>
    </form>
  );
}

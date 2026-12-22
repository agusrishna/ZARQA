'use client';

import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { FieldRow, FormCard, NumberInput, inlineInput } from '@/components/seller/product/FormUi';
import { ProductPicker, VariantChips } from '@/components/seller/promo/ProductPicker';
import { VariantPriceTable } from '@/components/seller/promo/VariantPriceTable';
import { formatRupiah } from '@/lib/format';
import { ADDON_MAX_PRODUCTS, ADDON_MAX_UNITS, BUNDLE_MAX_PRODUCTS, validateAddonDraft, validateBundleDraft, type Bundle } from '@/lib/product/bundles';
import { bundleBelowCost } from '@/lib/product/margin';
import { variantPrice } from '@/lib/product/variantPrice';
import { fillRows, promoRows, type PromoRow } from '@/lib/seller/variantPromo';
import type { Product } from '@/lib/types/product';

const without = <T,>(record: Record<string, T>, id: string) => Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

export type BundleRow = Bundle & { isActive: boolean };

function addonRows(product: Product, prices?: Record<string, number>): PromoRow[] {
  return promoRows(product, 'discount').map((row) => (prices ? { ...row, on: row.sku in prices, price: prices[row.sku] ?? NaN } : row));
}

/** Creates or changes one set deal (paket) or add-on deal (kombo). Owner only. */
export function BundleEditor({ kind, row, products, onDone }: { kind: 'set' | 'addon'; row: BundleRow | null; products: Product[]; onDone: (message: string) => void }) {
  const catalog = new Map(products.map((product) => [product.id, product]));
  const known = (row?.productIds ?? []).filter((id) => catalog.has(id));
  const [title, setTitle] = useState(row?.title ?? '');
  const [picked, setPicked] = useState<string[]>(known);
  const [skus, setSkus] = useState<Record<string, string[]>>(row && row.kind !== 'addon' ? row.skus ?? {} : {});
  const [saving, setSaving] = useState(row && row.kind !== 'addon' ? row.discountPerSet : NaN);
  const [most, setMost] = useState(row?.kind === 'addon' ? row.maxAddons : 1);
  const [rows, setRows] = useState<Record<string, PromoRow[]>>(() => (row?.kind === 'addon'
    ? Object.fromEntries(known.filter((id) => id !== row.productIds[0]).map((id) => [id, addonRows(catalog.get(id)!, row.addonPrices[id] ?? {})])) : {}));
  const [percent, setPercent] = useState(NaN);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pickedKey = picked.join(',');
  useEffect(() => {
    let active = true;
    Promise.all((pickedKey ? pickedKey.split(',') : []).map((id) => getDoc(doc(db, 'products', id, 'costs', 'current'))
      .then((snap) => [id, Number(snap.data()?.base_hpp ?? 0)] as const).catch(() => [id, 0] as const)))
      .then((loaded) => { if (active) setCosts(Object.fromEntries(loaded)); });
    return () => { active = false; };
  }, [pickedKey]);

  const names = Object.fromEntries(picked.map((id) => [id, catalog.get(id)?.name ?? id]));
  // The cheapest set decides whether the saving is too large.
  const prices = Object.fromEntries(picked.map((id) => {
    const product = catalog.get(id)!;
    const counted = product.variants.filter((v) => !skus[id] || skus[id].includes(v.sku));
    return [id, counted.length ? Math.min(...counted.map((v) => variantPrice(product, v))) : product.price];
  }));
  const margin = kind === 'set' && saving > 0 && picked.every((id) => id in costs) ? bundleBelowCost(picked, prices, costs, saving) : null;
  const [main, ...addons] = picked;

  function toggle(product: Product) {
    setError('');
    if (picked.includes(product.id)) {
      setPicked(picked.filter((id) => id !== product.id));
      setSkus((current) => without(current, product.id));
      setRows((current) => without(current, product.id));
      return;
    }
    setPicked([...picked, product.id]);
    if (kind === 'addon' && picked.length) setRows({ ...rows, [product.id]: addonRows(product) });
  }

  function pickMain(product: Product) {
    setError('');
    setPicked(main === product.id ? [] : [product.id, ...addons.filter((id) => id !== product.id)]);
    if (main === product.id) setRows({});
    else setRows((current) => without(current, product.id));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const isActive = row?.isActive ?? true;
    let data: Record<string, unknown>;
    let problem: string | null;
    if (kind === 'set') {
      const limited = Object.fromEntries(Object.entries(skus).filter(([id]) => picked.includes(id)));
      const draft = { title: title.trim(), productIds: picked, discountPerSet: saving };
      problem = validateBundleDraft(draft, prices);
      data = { ...draft, ...(Object.keys(limited).length ? { skus: limited } : {}), isActive };
    } else {
      const addonPrices = Object.fromEntries(addons.map((id) => [id, Object.fromEntries((rows[id] ?? []).filter((r) => r.on).map((r) => [r.sku, r.price]))]));
      const regular = Object.fromEntries(addons.map((id) => [id, Object.fromEntries((rows[id] ?? []).map((r) => [r.sku, r.regular]))]));
      const draft = { title: title.trim(), productIds: picked, addonPrices, maxAddons: most };
      problem = validateAddonDraft(draft, regular, names);
      data = { ...draft, kind: 'addon', isActive };
    }
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError('');
    try {
      const ref = collection(db, 'zarqa_bundles');
      if (row) await setDoc(doc(ref, row.id), { ...data, updatedAt: serverTimestamp() });
      else await addDoc(ref, { ...data, updatedAt: serverTimestamp() });
      onDone(`${kind === 'set' ? 'Paket' : 'Kombo'} tersimpan. Potongan berlaku otomatis di checkout.`);
    } catch {
      setError('Belum tersimpan. Periksa koneksi lalu coba lagi.');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} aria-label={kind === 'set' ? 'Paket hemat' : 'Kombo hemat'} className="grid grid-cols-1 gap-3">
      <FormCard label="Rincian">
        <FieldRow title={kind === 'set' ? 'Nama paket' : 'Nama kombo'} required><input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Gamis + kerudung" className={inlineInput} /></FieldRow>
        {kind === 'set'
          ? <FieldRow title="Potongan per paket" required detail={picked.length > 1 ? `Harga satu paket mulai ${formatRupiah(picked.reduce((sum, id) => sum + prices[id], 0))}` : undefined}><NumberInput money value={saving} onChange={setSaving} placeholder="Rp" className={inlineInput} /></FieldRow>
          : <FieldRow title="Tambahan per produk utama" required detail={`Paling banyak ${ADDON_MAX_UNITS}`}><NumberInput value={most} onChange={setMost} className={inlineInput} /></FieldRow>}
      </FormCard>
      {margin?.text && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{margin.text}</p>}
      {margin && margin.missing.length > 0 && <p className="px-1 text-xs text-neutral-600">HPP belum diisi untuk {margin.missing.map((id) => names[id]).join(', ')}, jadi pengecekan rugi belum lengkap.</p>}

      {kind === 'set' ? (
        <section aria-label="Produk paket" className="grid grid-cols-1 gap-3 rounded-xl bg-white p-3">
          <h2 className="text-[15px] font-medium text-neutral-900">Produk ({picked.length}/{BUNDLE_MAX_PRODUCTS})</h2>
          <ProductPicker products={products} picked={picked} max={BUNDLE_MAX_PRODUCTS} onToggle={toggle} />
          {picked.map((id) => (
            <div key={id} className="grid gap-2 border-t border-neutral-100 pt-3">
              <p className="text-sm text-neutral-900">{names[id]}</p>
              <VariantChips product={catalog.get(id)!} skus={skus[id]} onChange={(next) => setSkus((current) => (next ? { ...current, [id]: next } : without(current, id)))} />
            </div>
          ))}
        </section>
      ) : (
        <>
          <section aria-label="Produk utama" className="grid grid-cols-1 gap-3 rounded-xl bg-white p-3">
            <h2 className="text-[15px] font-medium text-neutral-900">Produk utama{main && <span className="block text-sm font-normal text-accent">{names[main]}</span>}</h2>
            <ProductPicker products={products} picked={main ? [main] : []} max={2} onToggle={pickMain} />
          </section>
          {main && (
            <section aria-label="Produk tambahan" className="grid grid-cols-1 gap-3 rounded-xl bg-white p-3">
              <h2 className="text-[15px] font-medium text-neutral-900">Produk tambahan ({addons.length}/{ADDON_MAX_PRODUCTS})</h2>
              <ProductPicker products={products.filter((p) => p.id !== main)} picked={addons} max={ADDON_MAX_PRODUCTS} onToggle={toggle} />
              {addons.length > 0 && <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1 text-xs text-neutral-600">Isi sekaligus, diskon (%)<NumberInput value={percent} onChange={setPercent} placeholder="10" className="mt-1 min-h-10 w-full rounded border border-neutral-300 px-2 text-base text-neutral-900" /></label>
                <button type="button" disabled={!(percent > 0 && percent < 100)} onClick={() => setRows(Object.fromEntries(Object.entries(rows).map(([id, list]) => [id, fillRows(list, percent, 0)])))} className="min-h-10 rounded-lg border border-accent px-3 text-sm text-accent disabled:opacity-40">Terapkan</button>
              </div>}
            </section>
          )}
          {addons.map((id) => rows[id] && <VariantPriceTable key={id} product={catalog.get(id)!} rows={rows[id]} quota={false} hpp={costs[id]} priceLabel="Harga kombo"
            onChange={(next) => { setError(''); setRows({ ...rows, [id]: next }); }} onRemove={() => toggle(catalog.get(id)!)} />)}
        </>
      )}
      <p className="px-1 text-xs text-neutral-600">{kind === 'set'
        ? 'Pembeli yang membeli satu dari setiap produk mendapat potongan per paket. Satu barang hanya dihitung untuk satu paket.'
        : 'Setiap satu produk utama membuka harga kombo untuk sejumlah produk tambahan. Varian yang dimatikan tetap dijual dengan harga biasa.'} Barang yang sedang flash sale tidak dihitung.</p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-12 rounded-lg bg-accent text-base font-medium text-white disabled:opacity-40">{busy ? 'Menyimpan…' : 'Simpan'}</button>
    </form>
  );
}

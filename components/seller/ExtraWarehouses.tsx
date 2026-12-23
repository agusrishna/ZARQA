'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { MAX_WAREHOUSES, parseWarehouse, placeStock, type Warehouse, type WarehouseDraft } from '@/lib/seller/warehouses';
import type { ProductVariant } from '@/lib/types/product';
import { AreaPicker, type SelectedArea } from '@/components/customer/AreaPicker';
import { PointPicker } from '@/components/ui/PointPicker';
import type { Point } from '@/lib/shipping/point';

const settingsRef = () => doc(db, 'zarqa_settings', 'warehouses');
const EMPTY_DRAFT: WarehouseDraft = { name: '', originName: '', originPhone: '', originAddress: '', originAreaId: '', originAreaLabel: '' };
const EMPTY_AREA: SelectedArea = { district_id: '', province: '', city: '', district: '', postalCode: '' };
const field = 'w-full min-w-0 rounded-md border border-neutral-300 p-2';
const box = 'grid gap-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm';

export function ExtraWarehouses() {
  const queries = useQueryClient();
  const { data: list, isError } = useQuery({ queryKey: ['warehouses'], queryFn: async () => ((await getDoc(settingsRef())).data()?.list ?? []) as Warehouse[] });
  const [draft, setDraft] = useState<WarehouseDraft>(EMPTY_DRAFT);
  const [area, setArea] = useState<SelectedArea>(EMPTY_AREA);
  const [point, setPoint] = useState<Point | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (isError) return <p role="alert" className="text-sm text-red-700">Gudang tambahan belum dapat dimuat.</p>;
  if (!list) return <p role="status" className="text-sm text-neutral-500">Memuat gudang tambahan…</p>;
  const set = (patch: Partial<WarehouseDraft>) => setDraft((d) => ({ ...d, ...patch }));

  async function store(next: Warehouse[]) {
    setBusy(true);
    setError('');
    try {
      await setDoc(settingsRef(), { list: next, updatedAt: serverTimestamp() });
      await queries.invalidateQueries({ queryKey: ['warehouses'] });
      return true;
    } catch {
      setError('Belum tersimpan. Coba lagi.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    const parsed = parseWarehouse(draft, point, crypto.randomUUID().replace(/-/g, '').slice(0, 12));
    if ('error' in parsed) return setError(parsed.error);
    if (await store([...list!, parsed.warehouse])) {
      setDraft(EMPTY_DRAFT); setArea(EMPTY_AREA); setPoint(null); setAdding(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-xl grid-cols-1 gap-3">
      <section className={box} aria-label="Gudang tambahan">
        <h2 className="font-semibold text-neutral-900">Gudang tambahan</h2>
        <p className="text-xs text-neutral-600">Pesanan dikirim dari gudang utama. Kalau stoknya di sana kurang, ongkir dan pickup memakai gudang tambahan yang punya semua barang pesanan.</p>
        {list.map((w) => (
          <div key={w.id} className="flex items-start justify-between gap-3 border-t border-neutral-100 pt-2">
            <span className="min-w-0"><span className="block font-medium">{w.name}</span><span className="block break-words text-xs text-neutral-600">{w.originAddress}, {w.originAreaLabel}</span></span>
            {removing === w.id
              ? <span className="flex shrink-0 gap-3 text-xs"><button type="button" disabled={busy} onClick={() => { setRemoving(''); void store(list.filter((x) => x.id !== w.id)); }} className="py-1 font-medium text-red-700">Ya, hapus</button><button type="button" onClick={() => setRemoving('')} className="py-1">Tidak</button></span>
              : <button type="button" onClick={() => setRemoving(w.id)} className="shrink-0 py-1 text-xs text-neutral-600 underline">Hapus</button>}
          </div>
        ))}
        {!adding ? list.length < MAX_WAREHOUSES && <button type="button" onClick={() => setAdding(true)} className="min-h-11 justify-self-start rounded-md border border-accent px-4 font-medium text-accent">Tambah gudang</button> : (
          <form onSubmit={add} className="grid gap-2 border-t border-neutral-100 pt-2">
            <label>Nama gudang<input value={draft.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} className={field} /></label>
            <label>Nama kontak<input value={draft.originName} maxLength={80} onChange={(e) => set({ originName: e.target.value })} className={field} /></label>
            <label>Telepon<input value={draft.originPhone} inputMode="tel" maxLength={20} onChange={(e) => set({ originPhone: e.target.value })} className={field} /></label>
            <label>Alamat lengkap<textarea value={draft.originAddress} maxLength={300} rows={3} onChange={(e) => set({ originAddress: e.target.value })} className={field} /></label>
            <AreaPicker value={area} onSelect={(next) => { setArea(next); set({ originAreaId: next.district_id, originAreaLabel: [next.district, next.city, next.province, next.postalCode].filter(Boolean).join(', ') }); }} />
            <PointPicker value={point} onChange={setPoint} allowPaste hint="Hanya untuk kurir instan. Ambil saat kamu berada di gudang itu." />
            <div className="flex gap-3">
              <button type="submit" disabled={busy} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50">{busy ? 'Menyimpan…' : 'Simpan gudang'}</button>
              <button type="button" onClick={() => { setAdding(false); setError(''); }} className="min-h-11 px-2">Batal</button>
            </div>
          </form>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </section>
      {list.length > 0 && <StockPerWarehouse warehouses={list} />}
    </div>
  );
}

function StockPerWarehouse({ warehouses }: { warehouses: Warehouse[] }) {
  const { data: products } = useQuery({
    queryKey: ['warehouse-products'],
    queryFn: async () => (await getDocs(query(collection(db, 'products'), orderBy('name'), limit(1000)))).docs
      .map((d) => ({ id: d.id, name: String(d.data().name), variants: (d.data().variants ?? []) as ProductVariant[] })),
  });
  const queries = useQueryClient();
  const [id, setId] = useState('');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const product = products?.find((p) => p.id === id);
  const valueOf = (v: ProductVariant, w: string) => typed[`${v.sku} ${w}`] ?? String(v.at?.[w] ?? 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!product) return;
    const shares = Object.fromEntries(product.variants.map((v) => [v.sku, Object.fromEntries(warehouses.map((w) => [w.id, Number(valueOf(v, w.id).trim() || 0)]))]));
    setBusy(true);
    setMessage(null);
    try {
      // Read again inside the transaction: stock and orders move while this page is open.
      await runTransaction(db, async (transaction) => {
        const ref = doc(db, 'products', product.id);
        const current = ((await transaction.get(ref)).data()?.variants ?? []) as ProductVariant[];
        const placed = placeStock(current, shares);
        if ('error' in placed) throw new RangeError(placed.error);
        transaction.update(ref, { variants: placed.variants, updatedAt: serverTimestamp() });
      });
      await queries.invalidateQueries({ queryKey: ['warehouse-products'] });
      setTyped({});
      setMessage({ ok: true, text: 'Pembagian stok tersimpan.' });
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof RangeError ? cause.message : 'Belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={box} aria-label="Stok per gudang">
      <h2 className="font-semibold text-neutral-900">Stok per gudang</h2>
      <p className="text-xs text-neutral-600">Tulis berapa dari stok yang ada di tiap gudang tambahan. Sisanya dihitung ada di gudang utama.</p>
      <label><span className="sr-only">Produk</span>
        <select value={id} onChange={(e) => { setId(e.target.value); setTyped({}); setMessage(null); }} className={field}>
          <option value="">{products ? 'Pilih produk' : 'Memuat produk…'}</option>
          {products?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
      {product && (
        <form onSubmit={save} className="grid gap-3">
          {product.variants.map((v) => (
            <fieldset key={v.sku} className="grid gap-2 border-t border-neutral-100 pt-2">
              <legend className="font-medium">{[v.color, v.size].filter(Boolean).join(', ') || v.sku} <span className="font-normal text-neutral-600">· stok {v.stock}</span></legend>
              {warehouses.map((w) => (
                <label key={w.id} className="flex items-center justify-between gap-3">{w.name}
                  <input inputMode="numeric" value={valueOf(v, w.id)} onChange={(e) => { setTyped({ ...typed, [`${v.sku} ${w.id}`]: e.target.value }); setMessage(null); }} className="w-24 rounded-md border border-neutral-300 p-2 text-right" />
                </label>
              ))}
            </fieldset>
          ))}
          <button type="submit" disabled={busy} className="min-h-11 justify-self-start rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50">{busy ? 'Menyimpan…' : 'Simpan pembagian'}</button>
        </form>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-accent' : 'text-red-700'}>{message.text}</p>}
    </section>
  );
}

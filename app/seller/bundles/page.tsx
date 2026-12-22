'use client';

import { useEffect, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { formatRupiah } from '@/lib/format';
import { bundleBelowCost } from '@/lib/product/margin';
import { BUNDLE_MAX_ACTIVE, BUNDLE_MAX_PRODUCTS, validateBundleDraft } from '@/lib/product/bundles';

interface Row { id: string; title: string; productIds: string[]; discountPerSet: number; isActive: boolean }
interface ProductOption { id: string; name: string; price: number }

const bundlesRef = collection(db, 'zarqa_bundles');

export default function SellerBundlesPage() {
  const { isOwner } = useRole();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(0);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // HPP per picked product (owner-only reads), for the below-cost warning.
  const [costs, setCosts] = useState<Record<string, number>>({});

  useEffect(() => onSnapshot(query(bundlesRef, orderBy('updatedAt', 'desc'), limit(100)),
    (snap) => setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Row, 'id'>) }))),
    () => setRows([])), []);

  useEffect(() => {
    getDocs(query(collection(db, 'products'), where('isActive', '==', true), limit(500)))
      .then((snap) => setProducts(snap.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? ''), price: Number(d.data().price ?? 0) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'))))
      .catch(() => setMessage({ ok: false, text: 'Daftar produk belum dapat dimuat.' }));
  }, []);

  const pickedKey = picked.join(',');
  useEffect(() => {
    if (!isOwner) return;
    const missing = pickedKey ? pickedKey.split(',').filter((id) => !(id in costs)) : [];
    if (!missing.length) return;
    Promise.all(missing.map((id) => getDoc(doc(db, 'products', id, 'costs', 'current'))
      .then((snap) => [id, Number(snap.data()?.base_hpp ?? 0)] as const).catch(() => [id, 0] as const)))
      .then((loaded) => setCosts((prev) => ({ ...prev, ...Object.fromEntries(loaded) })));
  }, [isOwner, pickedKey, costs]);

  if (!isOwner) return <p className="text-sm text-neutral-700">Paket hemat hanya untuk owner.</p>;

  const prices = Object.fromEntries(products.map((p) => [p.id, p.price]));
  const names = Object.fromEntries(products.map((p) => [p.id, p.name]));
  // Wait for every picked cost so the warning does not flash while loading.
  const margin = picked.every((id) => id in costs) ? bundleBelowCost(picked, prices, costs, Number(saving)) : null;
  const activeCount = rows?.filter((r) => r.isActive).length ?? 0;
  const shown = products.filter((p) => !filter.trim() || p.name.toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 30);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const draft = { title: title.trim(), productIds: picked, discountPerSet: Number(saving) };
    const problem = validateBundleDraft(draft, prices);
    if (problem) return setMessage({ ok: false, text: problem });
    if (activeCount >= BUNDLE_MAX_ACTIVE) return setMessage({ ok: false, text: `Paling banyak ${BUNDLE_MAX_ACTIVE} paket aktif.` });
    setBusy(true);
    try {
      await addDoc(bundlesRef, { ...draft, isActive: true, updatedAt: serverTimestamp() });
      setTitle(''); setPicked([]); setSaving(0);
      setMessage({ ok: true, text: 'Paket aktif. Potongan berlaku di checkout.' });
    } catch {
      setMessage({ ok: false, text: 'Paket belum tersimpan. Coba lagi.' });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: Row) {
    try {
      await updateDoc(doc(bundlesRef, row.id), { title: row.title, productIds: row.productIds, discountPerSet: row.discountPerSet, isActive: !row.isActive, updatedAt: serverTimestamp() });
    } catch {
      setMessage({ ok: false, text: 'Status paket belum berubah. Coba lagi.' });
    }
  }

  async function remove(row: Row) {
    try { await deleteDoc(doc(bundlesRef, row.id)); } catch { setMessage({ ok: false, text: 'Paket belum terhapus. Coba lagi.' }); }
  }

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Paket hemat</h1>
        <p className="text-sm text-neutral-600">Pembeli yang membeli satu dari setiap produk dalam paket mendapat potongan per paket. Satu unit hanya dihitung untuk satu paket; paket dengan potongan terbesar dipakai lebih dulu.</p>
      </div>
      <form onSubmit={create} className="grid gap-3 rounded-lg border border-neutral-200 bg-white p-3">
        <h2 className="text-sm font-semibold text-neutral-900">Paket baru</h2>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Nama paket</span>
          <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} className="rounded-md border border-neutral-300 p-2" placeholder="Gamis + kerudung" /></label>
        <div className="grid gap-1 text-sm">
          <span className="text-xs text-neutral-600">Produk ({picked.length}/{BUNDLE_MAX_PRODUCTS})</span>
          {picked.length > 0 && (
            <ul className="flex flex-wrap gap-1">
              {picked.map((id) => (
                <li key={id}><button type="button" onClick={() => setPicked(picked.filter((x) => x !== id))}
                  className="rounded-full border border-neutral-300 px-2 py-0.5 text-xs">{names[id] ?? id} ✕</button></li>
              ))}
            </ul>
          )}
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Cari produk aktif" className="rounded-md border border-neutral-300 p-2" />
          <ul className="max-h-48 overflow-y-auto rounded-md border border-neutral-200">
            {shown.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={picked.includes(p.id) || picked.length >= BUNDLE_MAX_PRODUCTS}
                  onClick={() => setPicked([...picked, p.id])}
                  className="flex w-full justify-between px-2 py-1.5 text-left text-sm hover:bg-neutral-50 disabled:opacity-40">
                  <span>{p.name}</span><span className="text-neutral-500">{formatRupiah(p.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <label className="grid gap-1 text-sm"><span className="text-xs text-neutral-600">Potongan per paket (Rp)</span>
          <input type="number" min="1" step="1" value={saving || ''} onChange={(e) => setSaving(Number(e.target.value))} className="rounded-md border border-neutral-300 p-2" />
          {picked.length > 1 && <span className="text-xs text-neutral-500">Harga satu paket {formatRupiah(picked.reduce((s, id) => s + (prices[id] ?? 0), 0))}</span>}
          {margin?.text && <span role="status" className="text-xs text-amber-800">{margin.text}</span>}
          {margin && margin.missing.length > 0 && <span className="text-xs text-neutral-500">HPP belum diisi untuk {margin.missing.map((id) => names[id] ?? id).join(', ')}, jadi pengecekan rugi belum lengkap.</span>}
        </label>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.text}</p>}
        <button type="submit" disabled={busy} className="justify-self-start rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Buat paket</button>
      </form>
      {rows === null && <p role="status" className="text-sm text-neutral-500">Memuat paket…</p>}
      {rows && rows.length === 0 && <p className="text-sm text-neutral-600">Belum ada paket.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span>
                <span className="font-medium text-neutral-900">{row.title}</span> · hemat {formatRupiah(row.discountPerSet)}
                <span className="block text-xs text-neutral-500">{row.productIds.map((id) => names[id] ?? id).join(' + ')}</span>
              </span>
              <span className="flex gap-2">
                <button type="button" onClick={() => toggle(row)} className="rounded-md border border-neutral-300 px-2 py-1 text-xs">{row.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
                <button type="button" onClick={() => remove(row)} className="rounded-md border border-neutral-300 px-2 py-1 text-xs">Hapus</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

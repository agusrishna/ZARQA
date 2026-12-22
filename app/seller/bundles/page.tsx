'use client';

import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { BundleEditor, type BundleRow } from '@/components/seller/promo/BundleEditor';
import { FormScreen } from '@/components/seller/product/FormUi';
import { EmptyState, Loading } from '@/components/seller/SellerUi';
import { formatRupiah } from '@/lib/format';
import { BUNDLE_MAX_ACTIVE } from '@/lib/product/bundles';

const bundlesRef = collection(db, 'zarqa_bundles');

export default function SellerBundlesPage() {
  const { isOwner, loading } = useRole();
  const products = useActiveProductsQuery();
  const [rows, setRows] = useState<BundleRow[] | null>(null);
  const [open, setOpen] = useState<{ kind: 'set' | 'addon'; row: BundleRow | null } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => onSnapshot(query(bundlesRef, orderBy('updatedAt', 'desc'), limit(100)),
    (snap) => setRows(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as BundleRow)),
    () => { setRows([]); setMessage({ ok: false, text: 'Daftar paket belum dapat dimuat.' }); }), []);

  if (loading) return <Loading />;
  if (!isOwner) return <p className="text-sm text-neutral-700">Paket dan kombo hemat hanya untuk owner.</p>;
  const names = new Map((products.data ?? []).map((p) => [p.id, p.name]));
  const full = (rows?.filter((r) => r.isActive).length ?? 0) >= BUNDLE_MAX_ACTIVE;
  const limitText = `Paling banyak ${BUNDLE_MAX_ACTIVE} paket dan kombo aktif. Nonaktifkan salah satu dulu.`;

  function start(kind: 'set' | 'addon', row: BundleRow | null) {
    if (!row && full) { setMessage({ ok: false, text: limitText }); return; }
    setMessage(null);
    setOpen({ kind, row });
  }

  async function run(work: Promise<void>, failed: string) {
    setMessage(null);
    try { await work; } catch { setMessage({ ok: false, text: failed }); }
  }

  function toggle(row: BundleRow) {
    if (!row.isActive && full) { setMessage({ ok: false, text: limitText }); return; }
    void run(updateDoc(doc(bundlesRef, row.id), { isActive: !row.isActive, updatedAt: serverTimestamp() }), 'Status belum berubah. Coba lagi.');
  }

  const button = 'min-h-10 flex-1 rounded-lg border px-2 text-sm';
  return (
    <section className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Paket dan kombo hemat</h1>
      <div className="grid grid-cols-2 gap-2">
        {([['set', 'Paket hemat', 'Beli satu dari tiap produk, dapat potongan'], ['addon', 'Kombo hemat', 'Beli produk utama, tambahan lebih murah']] as const).map(([kind, label, detail]) => (
          <button key={kind} type="button" disabled={!products.data} onClick={() => start(kind, null)} className="rounded-xl border border-accent bg-white p-3 text-left disabled:opacity-40">
            <span className="block text-[15px] font-medium text-accent">+ {label}</span><span className="text-xs text-neutral-600">{detail}</span></button>
        ))}
      </div>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-xl p-3 text-sm ${message.ok ? 'bg-accent-soft text-accent' : 'bg-red-50 text-red-800'}`}>{message.text}</p>}
      {rows === null ? <Loading /> : rows.length === 0 ? <EmptyState title="Belum ada paket atau kombo">Buat yang pertama lewat tombol di atas.</EmptyState> : (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li key={row.id} className="grid gap-3 rounded-xl bg-white p-3">
              <div className="flex items-start justify-between gap-3 text-sm">
                <p className="min-w-0"><span className="font-medium text-neutral-900">{row.title}</span>
                  <span className="block text-xs text-neutral-600">{row.kind === 'addon' ? `Kombo · ${row.maxAddons} tambahan per produk utama` : `Paket · hemat ${formatRupiah(row.discountPerSet)}`}</span>
                  <span className="block text-xs text-neutral-600">{row.productIds.map((id) => `${names.get(id) ?? 'Produk tidak aktif'}${row.kind !== 'addon' && row.skus?.[id] ? ` (${row.skus[id].length} varian)` : ''}`).join(' + ')}</span></p>
                <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${row.isActive ? 'bg-accent text-white' : 'bg-neutral-100 text-neutral-700'}`}>{row.isActive ? 'Aktif' : 'Nonaktif'}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={!products.data} onClick={() => start(row.kind === 'addon' ? 'addon' : 'set', row)} className={`${button} border-accent text-accent disabled:opacity-40`}>Ubah</button>
                <button type="button" onClick={() => toggle(row)} className={`${button} border-neutral-300 text-neutral-900`}>{row.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
                <button type="button" onClick={() => { if (window.confirm(`Hapus ${row.title}?`)) void run(deleteDoc(doc(bundlesRef, row.id)), 'Belum terhapus. Coba lagi.'); }} className={`${button} border-neutral-300 text-red-700`}>Hapus</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {open && products.data && (
        <FormScreen title={`${open.row ? 'Ubah' : 'Buat'} ${open.kind === 'set' ? 'paket hemat' : 'kombo hemat'}`} onClose={() => setOpen(null)} done={null}>
          <div className="p-3"><BundleEditor kind={open.kind} row={open.row} products={products.data} onDone={(text) => { setOpen(null); setMessage({ ok: true, text }); }} /></div>
        </FormScreen>
      )}
    </section>
  );
}

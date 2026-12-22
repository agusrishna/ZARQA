'use client';

import { useEffect, useState } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import { DEFAULT_TOP_PICKS, MAX_TOP_PICKS, TOP_PICKS_TITLE_MAX, movePickUp, parseTopPicks, togglePick, type TopPicks } from '@/lib/storefront/topPicks';
import { Thumb } from '@/components/seller/SellerUi';
import { formatRupiah } from '@/lib/format';

const picksRef = doc(db, 'zarqa_storefront', 'top_picks');

/** Chooses the products shown as the shop's picks on every product page. */
export function TopPicksEditor() {
  const { data: products, isError } = useActiveProductsQuery();
  const [picks, setPicks] = useState<TopPicks | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    getDoc(picksRef).then(
      (snapshot) => { if (live) setPicks(snapshot.exists() ? parseTopPicks(snapshot.data()) : DEFAULT_TOP_PICKS); },
      () => { if (live) setMessage({ ok: false, text: 'Top Picks belum dapat dimuat. Coba muat ulang.' }); },
    );
    return () => { live = false; };
  }, []);

  function change(next: TopPicks) { setPicks(next); setMessage(null); }

  async function save() {
    if (!picks) return;
    const title = picks.title.trim();
    if (!title) { setMessage({ ok: false, text: 'Judul wajib diisi.' }); return; }
    setSaving(true);
    try {
      await setDoc(picksRef, { title, productIds: picks.productIds, updatedAt: serverTimestamp() });
      setMessage({ ok: true, text: picks.productIds.length ? 'Top Picks tersimpan dan tampil di halaman produk.' : 'Tersimpan. Top Picks disembunyikan karena belum ada produk.' });
    } catch {
      setMessage({ ok: false, text: 'Top Picks belum tersimpan. Coba lagi.' });
    } finally {
      setSaving(false);
    }
  }

  const byId = new Map(products?.map((product) => [product.id, product]));
  const term = search.trim().toLowerCase();
  const found = (products ?? []).filter((p) => !picks?.productIds.includes(p.id) && p.name.toLowerCase().includes(term)).slice(0, 8);

  return (
    <section aria-label="Top Picks" className="grid grid-cols-1 gap-3 rounded-xl bg-white p-4 sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-neutral-900">Top Picks</h2>
        <p className="text-sm text-neutral-600">Sampai {MAX_TOP_PICKS} produk pilihanmu, tampil di setiap halaman produk. Produk yang nonaktif tidak ditampilkan ke pembeli.</p>
      </div>
      {!picks || !products ? (
        <p role="status" className="text-sm text-neutral-600">{isError ? 'Daftar produk belum dapat dimuat.' : message ? '' : 'Memuat Top Picks…'}</p>
      ) : (
        <>
          <label className="block text-sm font-medium text-neutral-900">Judul
            <input value={picks.title} maxLength={TOP_PICKS_TITLE_MAX} onChange={(event) => change({ ...picks, title: event.target.value })}
              className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
          </label>
          <p className="text-sm font-medium text-neutral-900">Produk dipilih ({picks.productIds.length}/{MAX_TOP_PICKS})</p>
          {picks.productIds.length === 0 ? <p className="text-sm text-neutral-600">Belum ada produk. Tambahkan dari daftar di bawah.</p> : (
            <ol className="divide-y divide-neutral-100">
              {picks.productIds.map((id, index) => {
                const product = byId.get(id);
                const name = product?.name ?? 'Produk nonaktif atau dihapus';
                return (
                  <li key={id} className="flex items-center gap-3 py-2">
                    <Thumb src={product?.images?.[0]} size={44} />
                    <span className="line-clamp-2 min-w-0 flex-1 text-sm text-neutral-900">{name}</span>
                    <button type="button" aria-label={`Naikkan ${name}`} disabled={index === 0} onClick={() => change({ ...picks, productIds: movePickUp(picks.productIds, id) })} className="p-2 text-neutral-700 disabled:opacity-30"><ArrowUp size={18} aria-hidden="true" /></button>
                    <button type="button" aria-label={`Hapus ${name}`} onClick={() => change({ ...picks, productIds: togglePick(picks.productIds, id) })} className="p-2 text-neutral-700"><X size={18} aria-hidden="true" /></button>
                  </li>
                );
              })}
            </ol>
          )}
          {picks.productIds.length < MAX_TOP_PICKS && (
            <div className="grid grid-cols-1 gap-2">
              <label className="block text-sm font-medium text-neutral-900">Tambah produk
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama produk" className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2" />
              </label>
              {found.length === 0 && <p className="text-sm text-neutral-600">Tidak ada produk lain yang cocok.</p>}
              <ul className="divide-y divide-neutral-100">
                {found.map((product) => (
                  <li key={product.id}>
                    <button type="button" onClick={() => change({ ...picks, productIds: togglePick(picks.productIds, product.id) })} className="flex w-full items-center gap-3 py-2 text-left">
                      <Thumb src={product.images?.[0]} size={44} />
                      <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 text-neutral-900">{product.name}</span><span className="text-neutral-600">{formatRupiah(product.price)}</span></span>
                      <span className="rounded border border-accent px-2 py-1 text-xs text-accent">Tambah</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button type="button" disabled={saving} onClick={() => void save()} className="justify-self-start rounded-lg bg-accent px-5 py-3 font-medium text-white disabled:opacity-50">{saving ? 'Menyimpan…' : 'Simpan Top Picks'}</button>
        </>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-accent' : 'text-red-700'}`}>{message.text}</p>}
    </section>
  );
}

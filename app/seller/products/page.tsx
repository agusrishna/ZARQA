'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Product } from '@/lib/types/product';
import { availableStock } from '@/lib/types/product';
import { useRole } from '@/lib/auth/useRole';
import { ProductCsvPanel } from '@/components/seller/ProductCsvPanel';

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

const PAGE_SIZE = 25;

export default function SellerProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageStarts, setPageStarts] = useState<Array<QueryDocumentSnapshot | null>>([null]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const pageStart = pageStarts[pageIndex];
  const { isOwner } = useRole();

  useEffect(() => {
    let active = true;
    const base = collection(db, 'products');
    const q = pageStart
      ? query(base, orderBy('createdAt', 'desc'), startAfter(pageStart), limit(PAGE_SIZE + 1))
      : query(base, orderBy('createdAt', 'desc'), limit(PAGE_SIZE + 1));
    getDocs(q).then((snap) => {
      if (!active) return;
      const visible = snap.docs.slice(0, PAGE_SIZE);
      setProducts(visible.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
      setLastVisible(visible.at(-1) ?? null);
      setHasNext(snap.docs.length > PAGE_SIZE);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setError('Daftar produk belum dapat dimuat. Coba lagi.');
      setLastVisible(null);
      setHasNext(false);
      setLoading(false);
    });
    return () => { active = false; };
  }, [pageStart, refresh]);

  function goToPage(index: number, start?: QueryDocumentSnapshot) {
    if (start) setPageStarts((previous) => [...previous.slice(0, index), start]);
    setProducts([]);
    setLastVisible(null);
    setHasNext(false);
    setLoading(true);
    setError('');
    setPageIndex(index);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Produk</h1>
        <Link href="/seller/products/new" className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white">
          + Tambah Produk
        </Link>
      </div>
      {isOwner && <ProductCsvPanel onImported={() => { setLoading(true); setError(''); setRefresh((n) => n + 1); }} />}
      <p className="text-sm text-neutral-600">Halaman {pageIndex + 1} · maksimal {PAGE_SIZE} produk per halaman</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {loading && <p role="status" className="text-sm text-neutral-600">Memuat produk…</p>}
      {!loading && !error && products.length === 0 && (
        <p className="text-sm text-neutral-600">Belum ada produk pada halaman ini.</p>
      )}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
            <tr>
              <th className="p-3">Nama</th>
              <th className="p-3">Harga</th>
              <th className="p-3">Stok Tersedia</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const stock = p.variants.reduce((sum, v) => sum + availableStock(v), 0);
              return (
                <tr key={p.id} className="border-t border-neutral-100">
                  <td className="p-3">{p.name}</td>
                  <td className="p-3">{formatRupiah(p.price)}</td>
                  <td className="p-3">{stock}</td>
                  <td className="p-3">{p.isActive ? 'Aktif' : 'Nonaktif'}</td>
                  <td className="p-3">
                    <Link href={`/seller/products/${p.id}/edit`} className="text-xs underline">
                      Edit
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={() => { setLoading(true); setError(''); setRefresh((n) => n + 1); }} disabled={loading} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
          Muat ulang
        </button>
        <button type="button" onClick={() => goToPage(pageIndex - 1)} disabled={loading || pageIndex === 0} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
          Sebelumnya
        </button>
        <button type="button" onClick={() => lastVisible && goToPage(pageIndex + 1, lastVisible)} disabled={loading || !hasNext || !lastVisible} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
          Berikutnya
        </button>
      </div>
    </div>
  );
}

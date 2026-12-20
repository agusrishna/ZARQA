'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { formatRupiah } from '@/lib/format';
import type { DailyStats } from '@/lib/types/stats';
import { TrafficReport } from '@/components/seller/TrafficReport';

function lastSevenUtcDays() {
  const now = new Date();
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: 7 }, (_, index) => new Date(midnight - (6 - index) * 86_400_000).toISOString().slice(0, 10));
}

export default function SellerPerformancePage() {
  const { hasRole, loading: roleLoading } = useRole();
  const isStaff = hasRole('operations', 'marketing', 'finance');
  const isOwner = hasRole('finance');
  const [days, setDays] = useState<Array<Pick<DailyStats, 'date' | 'gmv' | 'orders_count' | 'items_sold'>>>([]);
  const [topProducts, setTopProducts] = useState<Array<{ id: string; name: string; soldCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (roleLoading || !isStaff) return;
    let active = true;
    const daily = Promise.all(lastSevenUtcDays().map(async (date) => {
      const snapshot = await getDoc(doc(db, 'daily_stats', date));
      const data = snapshot.data();
      return { date, gmv: Number(data?.gmv ?? 0), orders_count: Number(data?.orders_count ?? 0), items_sold: Number(data?.items_sold ?? 0) };
    }));
    const products = getDocs(query(collection(db, 'products'), orderBy('soldCount', 'desc'), limit(5)));
    Promise.all([daily, products]).then(([result, snapshot]) => {
      if (!active) return;
      setDays(result);
      setTopProducts(snapshot.docs.map((product) => ({ id: product.id, name: String(product.data().name ?? 'Produk'), soldCount: Number(product.data().soldCount ?? 0) })));
      setLoading(false);
    })
      .catch(() => { if (active) { setError('Data performa belum dapat dimuat.'); setLoading(false); } });
    return () => { active = false; };
  }, [isStaff, roleLoading]);

  if (roleLoading || (isStaff && loading)) return <p>Memuat performa...</p>;
  if (!isStaff) return <p>Halaman ini khusus staf ZARQA.</p>;
  const total = days.reduce((sum, day) => sum + day.gmv, 0);
  const orders = days.reduce((sum, day) => sum + day.orders_count, 0);
  const units = days.reduce((sum, day) => sum + day.items_sold, 0);
  const max = Math.max(1, ...days.map((day) => day.gmv));
  return <section className="mx-auto max-w-5xl space-y-5">
    <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">ZARQA Seller Center</p><h1 className="mt-1 font-serif text-3xl text-neutral-900">Performa penjualan</h1><p className="mt-2 text-sm text-neutral-700">Tujuh tanggal terakhir menurut UTC saat pesanan dibuat. Angka masuk setelah pembayaran lunas.</p></div>
    {error ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error} Muat ulang halaman untuk mencoba lagi.</p> : <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-sm text-neutral-700">Total tagihan lunas</p><p className="mt-2 text-xl font-semibold text-neutral-900">{formatRupiah(total)}</p></div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-sm text-neutral-700">Pesanan lunas</p><p className="mt-2 text-xl font-semibold text-neutral-900">{orders.toLocaleString('id-ID')}</p></div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4"><p className="text-sm text-neutral-700">Unit terjual</p><p className="mt-2 text-xl font-semibold text-neutral-900">{units.toLocaleString('id-ID')}</p></div>
      </div>
      <div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="font-semibold text-neutral-900">Tagihan per tanggal</h2><div className="mt-5 grid grid-cols-7 items-end gap-2" aria-label="Grafik tagihan harian">{days.map((day) => <div key={day.date} className="flex min-w-0 flex-col items-center gap-2" aria-label={`${day.date}: ${formatRupiah(day.gmv)}`}><span className="hidden max-w-full truncate text-[10px] text-neutral-700 sm:block">{formatRupiah(day.gmv)}</span><div className="flex h-32 w-full items-end rounded-t bg-neutral-100"><div className="w-full rounded-t bg-accent" style={{ height: `${Math.max(day.gmv ? 4 : 0, day.gmv / max * 100)}%` }} /></div><span className="text-xs text-neutral-700">{day.date.slice(8)}</span></div>)}</div></div>
      <div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="font-semibold text-neutral-900">Produk paling banyak terjual</h2><p className="mt-1 text-xs text-neutral-700">Berdasarkan jumlah terjual yang tersimpan pada katalog, maksimal lima produk.</p>{topProducts.length ? <ol className="mt-4 divide-y divide-neutral-200">{topProducts.map((product) => <li key={product.id} className="flex justify-between gap-3 py-3 text-sm"><Link href={`/seller/products/${product.id}/edit`} className="text-accent underline">{product.name}</Link><span className="shrink-0 font-semibold">{product.soldCount.toLocaleString('id-ID')} unit</span></li>)}</ol> : <p className="mt-4 text-sm text-neutral-700">Belum ada angka produk.</p>}</div>
    </>}
    {!error && days.length > 0 && <TrafficReport dates={days.map((day) => day.date)} ordersByDate={Object.fromEntries(days.map((day) => [day.date, day.orders_count]))} />}
    {isOwner && <Link href="/seller/finance" className="inline-block text-sm font-semibold text-accent underline">Lihat rincian keuangan</Link>}
  </section>;
}

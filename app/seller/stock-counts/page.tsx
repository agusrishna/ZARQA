'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { useStockCounts } from '@/lib/data/stockCounts';
import { netDifference, stockCountCsv } from '@/lib/seller/stockCount';

function wibDate(seconds?: number) {
  if (!seconds) return 'Baru saja';
  return new Date(seconds * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
}

export default function StockCountsPage() {
  const { hasRole } = useRole();
  const [pages, setPages] = useState(1);
  const allowed = hasRole('operations', 'warehouse_manager', 'warehouse_staff');
  const { records, more, error } = useStockCounts(allowed ? pages : 0);

  if (!allowed) return <p className="text-sm text-neutral-700">Riwayat stock opname untuk tim gudang dan operasional.</p>;

  function download() {
    if (!records?.length) return;
    const url = URL.createObjectURL(new Blob([stockCountCsv(records)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `zarqa-stock-opname-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="mx-auto grid max-w-4xl gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900">Riwayat stock opname</h1>
          <p className="text-sm text-neutral-600">Hitungan rak dari semua produk, terbaru di atas. Selisih positif berarti stok bertambah.</p>
        </div>
        <button type="button" onClick={download} disabled={!records?.length}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Unduh CSV</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!records && !error && <p role="status" className="text-sm text-neutral-500">Memuat riwayat…</p>}
      {records && records.length === 0 && <p className="text-sm text-neutral-600">Belum ada stock opname. Catat hitungan dari halaman edit produk.</p>}
      {records && records.length > 0 && (
        <ol className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {records.map((record) => {
            const net = netDifference(record);
            return (
              <li key={`${record.productId}/${record.id}`} className="grid gap-1 p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/seller/products/${record.productId}/edit`} className="font-medium text-neutral-900 underline-offset-2 hover:underline">
                    {record.productName || record.productId}
                  </Link>
                  <span className={`tabular-nums text-xs font-semibold ${net < 0 ? 'text-red-700' : net > 0 ? 'text-emerald-700' : 'text-neutral-600'}`}>
                    {record.lines.length === 0 ? 'Cocok semua' : `${net > 0 ? '+' : ''}${net} unit`}
                  </span>
                </div>
                <span className="text-xs text-neutral-500">
                  {wibDate(record.createdAtSeconds)} · {record.counted} varian dihitung · staf {record.actorUid.slice(0, 6)}
                  {record.note && ` · ${record.note}`}
                </span>
                {record.lines.length > 0 && (
                  <ul className="flex flex-wrap gap-x-3 text-xs text-neutral-700">
                    {record.lines.map((line) => (
                      <li key={line.sku} className="tabular-nums">{line.sku}: {line.before} → {line.counted}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {more && <button type="button" onClick={() => setPages(pages + 1)} className="justify-self-center rounded-md border border-neutral-300 px-3 py-1.5 text-sm">Muat lebih banyak</button>}
    </section>
  );
}

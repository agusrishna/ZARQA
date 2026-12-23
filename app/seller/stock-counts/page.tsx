'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { StockTabs } from '@/components/seller/StockTabs';
import { useCountSuggestionInputs, useStockCounts } from '@/lib/data/stockCounts';
import { countSuggestions, netDifference, stockCountCsv } from '@/lib/seller/stockCount';

function wibDate(seconds?: number) {
  if (!seconds) return 'Baru saja';
  return new Date(seconds * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
}

export default function StockCountsPage() {
  const { hasRole } = useRole();
  const [pages, setPages] = useState(1);
  const allowed = hasRole('operations', 'warehouse_manager', 'warehouse_staff');
  const { records, more, error } = useStockCounts(allowed ? pages : 0);
  const inputs = useCountSuggestionInputs(allowed);
  // Computed once per load; the page is not kept open for days.
  const [nowSeconds] = useState(() => Math.floor(Date.now() / 1000));
  const suggestions = inputs.products ? countSuggestions(inputs.products, nowSeconds) : null;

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
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-3">
      <StockTabs />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Riwayat stock opname</h1>
          <p className="text-sm text-neutral-600">Hitungan rak dari semua produk, terbaru di atas. Selisih positif berarti stok bertambah.</p>
        </div>
        <button type="button" onClick={download} disabled={!records?.length}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">Unduh CSV</button>
      </div>
      <section aria-labelledby="count-next" className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-3">
        <h2 id="count-next" className="text-sm font-semibold text-neutral-900">Perlu dihitung dulu</h2>
        <p className="text-xs text-neutral-600">Produk yang belum pernah atau lama tidak dihitung, laku keras, atau hampir habis. Hitung dari halaman edit produk.</p>
        {inputs.error && <p role="alert" className="text-xs text-red-700">{inputs.error}</p>}
        {!suggestions && !inputs.error && <p role="status" className="text-xs text-neutral-500">Memuat saran…</p>}
        {suggestions && suggestions.length === 0 && <p className="text-xs text-neutral-600">Semua produk baru dihitung. Tidak ada yang mendesak.</p>}
        {suggestions && suggestions.length > 0 && (
          <ol className="divide-y divide-neutral-100 text-sm">
            {suggestions.map((s) => (
              <li key={s.id}>
                <Link href={`/seller/products/${s.id}/edit`} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 hover:underline">
                  <span className="font-medium text-neutral-900">{s.name || s.id}</span>
                  <span className="text-xs text-neutral-600">{s.reasons.join(' · ')}</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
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

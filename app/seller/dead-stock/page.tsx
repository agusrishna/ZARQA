'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { StockTabs } from '@/components/seller/StockTabs';
import { formatRupiah } from '@/lib/format';
import { MAX_SALE_ORDERS, useCosts, useDeadStockInputs } from '@/lib/data/deadStock';
import { DEAD_WINDOWS, deadStock, lastSales, tiedUpValue, type DeadWindow } from '@/lib/seller/deadStock';

export default function DeadStockPage() {
  const { isOwner } = useRole();
  const [days, setDays] = useState<DeadWindow>(60);
  const [nowSeconds] = useState(() => Math.floor(Date.now() / 1000));
  const { products, orders, truncated, error } = useDeadStockInputs(isOwner);
  const dead = products && orders ? deadStock(products, lastSales(orders), nowSeconds, days) : null;
  const costs = useCosts(dead?.map((p) => p.id) ?? [], isOwner);
  const tied = dead ? tiedUpValue(dead, costs) : null;

  if (!isOwner) return <p className="text-sm text-neutral-700">Laporan stok mati hanya untuk owner.</p>;

  return (
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-3">
      <StockTabs />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Stok mati</h1>
          <p className="text-sm text-neutral-600">Produk aktif yang masih ada stoknya tetapi tidak terjual. Calon diskon, flash sale, atau paket hemat.</p>
        </div>
        <div role="group" aria-label="Lama tidak terjual" className="flex overflow-hidden rounded-md border border-neutral-300 text-sm">
          {DEAD_WINDOWS.map((window) => (
            <button key={window} type="button" onClick={() => setDays(window)} aria-pressed={days === window}
              className={`px-3 py-1.5 ${days === window ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-800'}`}>{window} hari</button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!dead && !error && <p role="status" className="text-sm text-neutral-500">Memuat stok dan penjualan…</p>}
      {truncated && <p className="text-xs text-amber-800">Penjualan yang terbaca dibatasi {MAX_SALE_ORDERS} pesanan terakhir, jadi sebagian produk bisa tampil padahal masih laku.</p>}
      {dead && tied && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-neutral-200 bg-white p-3"><p className="text-xs text-neutral-600">Produk</p><p className="text-lg font-semibold tabular-nums">{dead.length}</p></div>
          <div className="rounded-lg border border-neutral-200 bg-white p-3"><p className="text-xs text-neutral-600">Unit tertahan</p><p className="text-lg font-semibold tabular-nums">{dead.reduce((s, p) => s + p.units, 0)}</p></div>
          <div className="rounded-lg border border-neutral-200 bg-white p-3"><p className="text-xs text-neutral-600">Nilai tertahan (HPP)</p><p className="text-lg font-semibold tabular-nums">{formatRupiah(tied.value)}</p>
            {tied.missing > 0 && <p className="text-xs text-neutral-500">{tied.missing} produk belum punya HPP</p>}</div>
        </div>
      )}
      {dead && dead.length === 0 && <p className="text-sm text-neutral-600">Tidak ada stok mati untuk {days} hari terakhir.</p>}
      {dead && dead.length > 0 && (
        <ol className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {dead.map((product) => (
            <li key={product.id}>
              <Link href={`/seller/products/${product.id}/edit`} className="grid gap-0.5 p-3 text-sm hover:bg-neutral-50">
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-neutral-900">{product.name || product.id}</span>
                  <span className="tabular-nums text-neutral-800">{product.units} unit</span>
                </span>
                <span className="text-xs text-neutral-600">
                  {product.daysIdle === null ? 'Tidak terjual dalam 90 hari' : `Terakhir terjual ${product.daysIdle} hari lalu`}
                  {' · '}harga {formatRupiah(product.price)}
                  {costs[product.id] > 0 && ` · tertahan ${formatRupiah(product.units * costs[product.id])}`}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

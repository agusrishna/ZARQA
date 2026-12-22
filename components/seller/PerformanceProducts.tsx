'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { useShopTraffic } from '@/lib/data/shopTraffic';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import type { FinancePeriod } from '@/lib/seller/financePeriod';
import { change, previousPeriod, productSales, shortDay } from '@/lib/seller/performance';
import { formatRate, rate } from '@/lib/seller/traffic';
import { formatRupiah } from '@/lib/format';
import { toMs } from '@/lib/product/flashSale';
import { Card, CardTitle, ErrorNote, Loading, PillButton, PillRow, TabButton, Thumb } from '@/components/seller/SellerUi';
import { MetricTiles, type Metric } from '@/components/seller/MetricTiles';
import { TrendChart } from '@/components/seller/TrendChart';

type Key = 'sessions' | 'cart_adds' | 'cart_rate' | 'product_views' | 'units' | 'conversion';
const number = (value: number) => value.toLocaleString('id-ID');
const percent = (value: number) => `${value.toLocaleString('id-ID')}%`;
const METRICS: Array<{ key: Key; label: string; format: (value: number) => string }> = [
  { key: 'sessions', label: 'Pengunjung', format: number },
  { key: 'cart_adds', label: 'Masuk keranjang', format: number },
  { key: 'cart_rate', label: 'Rasio masuk keranjang', format: percent },
  { key: 'product_views', label: 'Pelihat produk', format: number },
  { key: 'units', label: 'Unit terjual', format: number },
  { key: 'conversion', label: 'Rasio konversi', format: percent },
];

interface Day { sessions: number; cart_adds: number; product_views: number; orders: number; units: number }
const read = (day: Day, key: Key) => {
  if (key === 'cart_rate') return rate(day.cart_adds, day.sessions);
  if (key === 'conversion') return rate(day.orders, day.sessions);
  return day[key];
};
const total = (days: Day[]): Day => days.reduce((sum, d) => ({
  sessions: sum.sessions + d.sessions, cart_adds: sum.cart_adds + d.cart_adds, product_views: sum.product_views + d.product_views,
  orders: sum.orders + d.orders, units: sum.units + d.units,
}), { sessions: 0, cart_adds: 0, product_views: 0, orders: 0, units: 0 });

const LISTS = [{ id: 'top', label: 'Terlaris' }, { id: 'new', label: 'Produk baru' }, { id: 'attention', label: 'Perlu perhatian' }] as const;
const SORTS = [{ id: 'sales', label: 'Penjualan' }, { id: 'views', label: 'Dilihat' }, { id: 'conversion', label: 'Rasio konversi' }] as const;

export function PerformanceProducts({ period }: { period: FinancePeriod }) {
  const { hasRole } = useRole();
  const canOrders = hasRole('operations', 'finance');
  const [selected, setSelected] = useState<Key>('sessions');
  const [list, setList] = useState<(typeof LISTS)[number]['id']>('top');
  const [sort, setSort] = useState<(typeof SORTS)[number]['id']>('sales');
  const [category, setCategory] = useState('');
  const traffic = useShopTraffic(period, true);
  const before = useShopTraffic(previousPeriod(period), true);
  const orders = usePaidOrdersInPeriod(period, canOrders);
  const { data: products, isError } = useActiveProductsQuery();

  if (traffic.isError) return <ErrorNote onRetry={() => { void traffic.refetch(); }}>Data kunjungan belum dapat dimuat.</ErrorNote>;
  const now = traffic.data && total(traffic.data.days);
  const previous = before.data && total(before.data.days);
  const metric = METRICS.find((m) => m.key === selected)!;
  const tiles: Metric<Key>[] = METRICS.map((m) => {
    const value = now ? read(now, m.key) : null;
    return { key: m.key, label: m.label, value: value === null ? '–' : m.format(value), delta: value !== null && previous ? change(value, read(previous, m.key) ?? undefined) : null };
  });

  const sold = new Map(productSales(orders.orders ?? []).map((p) => [p.productId, p]));
  const seen = new Map((traffic.data?.products ?? []).map((p) => [p.productId, p]));
  const categories = [...new Set((products ?? []).map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  const rows = (products ?? []).filter((p) => !category || p.category === category).map((product) => {
    const sales = sold.get(product.id);
    const views = seen.get(product.id)?.views ?? 0;
    return { product, sales: sales?.sales ?? 0, units: sales?.units ?? 0, views, conversion: rate(sales?.orders ?? 0, views), listedAt: toMs(product.createdAt) ?? 0 };
  });
  const value = (row: (typeof rows)[number]) => (sort === 'conversion' ? row.conversion ?? 0 : row[sort]);
  const listed = list === 'new' ? rows.sort((a, b) => b.listedAt - a.listedAt)
    : list === 'attention' ? rows.filter((r) => r.views > 0 && r.units === 0).sort((a, b) => b.views - a.views)
      : rows.filter((r) => r.sales > 0 || r.views > 0).sort((a, b) => value(b) - value(a) || b.views - a.views);
  const shown = listed.slice(0, 10);
  const cell = (label: string, text: string, strong: boolean) => (
    <div><dt className="text-[11px] text-neutral-600">{label}</dt><dd className={strong ? 'font-semibold text-accent' : 'text-neutral-900'}>{text}</dd></div>
  );

  return (
    <>
      <Card label="Angka utama">
        <CardTitle>Angka utama</CardTitle>
        <MetricTiles metrics={tiles} selected={selected} onSelect={setSelected} />
        {!traffic.data ? <Loading /> : traffic.data.days.length > 1 ? (
          <TrendChart title={metric.label} points={traffic.data.days.map((d) => ({ label: shortDay(d.date), value: read(d, selected) ?? 0 }))} format={metric.format} compact={(v) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(v)} />
        ) : <p className="py-2 text-sm text-neutral-600">Kunjungan dicatat per hari. Pilih 7 atau 30 hari untuk melihat grafiknya.</p>}
      </Card>

      <Card label="Produk">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-neutral-900">Produk</h2>
          <label className="text-sm text-neutral-700"><span className="sr-only">Kategori</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="max-w-40 rounded-md border border-neutral-300 bg-white px-2 py-1.5">
              <option value="">Semua kategori</option>{categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <div role="tablist" className="-mx-4 mt-2 flex border-b border-neutral-100">{LISTS.map((l) => <TabButton key={l.id} active={list === l.id} onClick={() => setList(l.id)}>{l.label}</TabButton>)}</div>
        {list === 'top' && canOrders && <div className="px-3 pt-3"><PillRow label="Urutkan produk">{SORTS.map((s) => <PillButton key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</PillButton>)}</PillRow></div>}
        {list === 'attention' && <p className="pt-3 text-sm text-neutral-600">Dilihat pembeli tetapi belum terjual pada periode ini. Periksa foto, harga, dan stoknya.</p>}
        {orders.error && <p role="alert" className="pt-3 text-sm text-red-800">{orders.error}</p>}
        {isError ? <p role="alert" className="py-6 text-sm text-red-800">Daftar produk belum dapat dimuat.</p> : !products || !traffic.data || orders.isLoading ? <Loading /> : shown.length === 0 ? <p className="py-8 text-center text-sm text-neutral-600">Belum ada produk untuk ditampilkan.</p> : (
          <ol>
            {shown.map((row, index) => (
              <li key={row.product.id} className="border-b border-neutral-100 py-3 last:border-b-0">
                <Link href={`/seller/products/${row.product.id}/edit`} className="flex gap-3">
                  <span className="relative">
                    <Thumb src={row.product.images?.[0]} size={56} />
                    {list === 'top' && index < 5 && <span className="absolute left-0 top-0 rounded-br-md bg-accent px-1.5 text-[10px] font-bold leading-4 text-white">TOP {index + 1}</span>}
                  </span>
                  <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 text-neutral-900">{row.product.name}</span><span className="text-neutral-600">{formatRupiah(row.product.price)}</span></span>
                </Link>
                <dl className="mt-2 grid grid-cols-3 gap-2 rounded-md bg-neutral-100 px-3 py-2 text-sm">
                  {cell('Penjualan', canOrders && !orders.error ? formatRupiah(row.sales) : '–', sort === 'sales')}
                  {cell('Dilihat', number(row.views), sort === 'views')}
                  {cell('Konversi', canOrders && !orders.error ? formatRate(row.conversion) : '–', sort === 'conversion')}
                </dl>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <p className="px-1 text-xs text-neutral-600">Kunjungan dihitung per sesi browser dan dicatat menurut tanggal UTC (pukul 07.00 sampai 07.00 WIB). Tiap hari menyimpan urutan 20 produk paling dilihat.</p>
    </>
  );
}

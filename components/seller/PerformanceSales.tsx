'use client';

import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { useShopCounts } from '@/lib/data/shopCounts';
import { useShopTraffic } from '@/lib/data/shopTraffic';
import { useActiveProductsQuery } from '@/lib/data/useProducts';
import type { FinancePeriod } from '@/lib/seller/financePeriod';
import { change, previousPeriod, productSales, salesFigures, salesSeries, shopRating, shortDay, type SalesFigures } from '@/lib/seller/performance';
import { CHANNEL_LABELS, formatRate, rate } from '@/lib/seller/traffic';
import { SpeedCard } from '@/components/seller/SpeedCard';
import { orderTabHref } from '@/lib/seller/orderTabs';
import { formatRupiah } from '@/lib/format';
import { Card, CardTitle, ErrorNote, Loading, RowLink, Thumb, figure } from '@/components/seller/SellerUi';
import { MetricTiles, type Metric } from '@/components/seller/MetricTiles';
import { TrendChart } from '@/components/seller/TrendChart';

const number = (value: number) => value.toLocaleString('id-ID');
const compact = (value: number) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

type Key = keyof SalesFigures;
const METRICS: Array<{ key: Key; label: string; format: (value: number) => string }> = [
  { key: 'sales', label: 'Penjualan', format: formatRupiah },
  { key: 'orders', label: 'Pesanan', format: number },
  { key: 'perOrder', label: 'Penjualan per pesanan', format: formatRupiah },
  { key: 'buyers', label: 'Pembeli', format: number },
  { key: 'perBuyer', label: 'Penjualan per pembeli', format: formatRupiah },
  { key: 'units', label: 'Unit terjual', format: number },
];

export function PerformanceSales({ period }: { period: FinancePeriod }) {
  const { hasRole, isOwner } = useRole();
  // Marketing may read daily totals but not orders, so it gets fewer figures.
  const canOrders = hasRole('operations', 'finance');
  const [now] = useState(() => new Date());
  const [selected, setSelected] = useState<Key>('sales');
  const before = previousPeriod(period);
  const current = usePaidOrdersInPeriod(period, canOrders);
  const previous = usePaidOrdersInPeriod(before, canOrders);
  const traffic = useShopTraffic(period, true);
  const { data: counts } = useShopCounts();
  const { data: products } = useActiveProductsQuery();

  const daily = !canOrders && traffic.data ? traffic.data.days.map((day) => ({
    label: shortDay(day.date),
    figures: { sales: day.sales, orders: day.orders, units: day.units, perOrder: day.orders ? Math.round(day.sales / day.orders) : 0, buyers: 0, perBuyer: 0 } satisfies SalesFigures,
  })) : null;
  const series = canOrders ? (current.orders ? salesSeries(current.orders, period, now) : null) : daily;
  const sum = (key: 'sales' | 'orders' | 'units') => (daily ?? []).reduce((n, d) => n + d.figures[key], 0);
  const figures: SalesFigures | null = canOrders ? (current.orders ? salesFigures(current.orders) : null)
    : daily && { sales: sum('sales'), orders: sum('orders'), units: sum('units'), perOrder: sum('orders') ? Math.round(sum('sales') / sum('orders')) : 0, buyers: 0, perBuyer: 0 };
  const compare = previous.orders && salesFigures(previous.orders);
  const shownMetrics = METRICS.filter((m) => canOrders || !['buyers', 'perBuyer'].includes(m.key));
  const tiles: Metric<Key>[] = shownMetrics.map((m) => ({
    key: m.key, label: m.label, value: figures ? m.format(figures[m.key]) : '–',
    delta: canOrders ? (figures && compare ? change(figures[m.key], compare[m.key]) : null) : undefined,
  }));
  const metric = METRICS.find((m) => m.key === selected)!;
  const top = current.orders ? productSales(current.orders) : [];
  const productTotal = top.reduce((n, p) => n + p.sales, 0);
  const sources = traffic.data ? Object.entries(traffic.data.total.sources).sort((a, b) => b[1] - a[1]) : [];
  const rating = products ? shopRating(products) : undefined;
  const error = canOrders ? current.error : traffic.isError ? 'Data penjualan belum dapat dimuat.' : '';

  return (
    <>
      <Card label="Angka utama">
        <CardTitle>Angka utama</CardTitle>
        {error ? <div className="mt-3"><ErrorNote onRetry={() => { void (canOrders ? current.refetch() : traffic.refetch()); }}>{error}</ErrorNote></div> : (
          <>
            <MetricTiles metrics={tiles} selected={selected} onSelect={setSelected} />
            {!series ? <Loading /> : series.length > 1 ? (
              <TrendChart title={metric.label} points={series.map((p) => ({ label: p.label, value: p.figures[selected] }))} format={metric.format} compact={compact} />
            ) : <p className="py-4 text-sm text-neutral-600">Grafik muncul setelah ada lebih dari satu titik waktu.</p>}
          </>
        )}
      </Card>

      <Card label="Sumber kunjungan">
        <CardTitle href={isOwner ? '/seller/attribution' : undefined} more="Atribusi pesanan">Sumber kunjungan</CardTitle>
        {traffic.isError ? <p role="alert" className="mt-3 text-sm text-red-800">Data kunjungan belum dapat dimuat.</p> : !traffic.data ? <Loading /> : sources.length === 0
          ? <p className="mt-3 text-sm text-neutral-600">Belum ada kunjungan tercatat pada periode ini.</p> : (
            <ul className="mt-3 grid gap-3">
              {sources.map(([channel, value]) => {
                const share = rate(value, traffic.data.total.sessions);
                return (
                  <li key={channel} className="text-sm">
                    <span className="flex justify-between gap-3"><span className="text-neutral-900">{CHANNEL_LABELS[channel] ?? channel}</span><span className="text-neutral-700">{number(value)} · {formatRate(share)}</span></span>
                    <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-accent-soft"><span className="block h-2 rounded-r bg-accent" style={{ width: `${Math.min(100, share ?? 0)}%` }} /></span>
                  </li>
                );
              })}
            </ul>
          )}
      </Card>

      {canOrders && current.orders && (
        <Card label="Penjualan per produk">
          <CardTitle>Penjualan per produk</CardTitle>
          {top.length === 0 ? <p className="mt-3 text-sm text-neutral-600">Belum ada produk terjual pada periode ini.</p> : (
            <ul className="mt-2">
              {top.slice(0, 5).map((p) => (
                <li key={p.productId} className="flex items-center gap-3 border-b border-neutral-100 py-2.5 last:border-b-0">
                  <Thumb src={p.image} size={44} />
                  <span className="min-w-0 flex-1 text-sm"><span className="block truncate text-neutral-900">{p.name}</span><span className="text-xs text-neutral-600">{number(p.units)} unit</span></span>
                  <span className="shrink-0 text-right text-sm font-medium text-neutral-900">{formatRupiah(p.sales)}<span className="block text-xs font-normal text-neutral-600">{formatRate(rate(p.sales, productTotal))}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {traffic.data && <SpeedCard vitals={traffic.data.vitals} />}

      <Card label="Data performa toko">
        <CardTitle>Data performa toko</CardTitle>
        <div className="mt-1">
          <RowLink href="/seller/products" title="Penilaian toko" value={rating === undefined ? '–' : rating ? `${rating.average.toLocaleString('id-ID')}/5` : 'Belum ada ulasan'} />
          {canOrders && <RowLink href={orderTabHref({ tab: 'to_ship', sub: 'to_process', sort: 'oldest' })} title="Terlambat diproses" value={figure(counts?.late)} />}
          {canOrders && <RowLink href={orderTabHref({ tab: 'failed' })} title="Pengiriman bermasalah" value={figure(counts?.failed)} />}
        </div>
      </Card>
      <p className="px-1 text-xs text-neutral-600">
        {canOrders ? `Penjualan dihitung saat pembayaran dikonfirmasi (WIB), termasuk pesanan yang kemudian dibatalkan. Dibandingkan dengan ${before.from === before.to ? 'hari' : `${series?.length ?? ''} hari`} sebelumnya. Hari ini belum genap satu hari.` : 'Angka harian menurut tanggal UTC saat pesanan dibuat.'}
      </p>
    </>
  );
}

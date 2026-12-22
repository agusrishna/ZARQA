'use client';

import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { formatPeriod, jakartaDate } from '@/lib/seller/financePeriod';
import { PERFORMANCE_PERIODS, performancePeriod, type PerformancePeriodId } from '@/lib/seller/performance';
import { PerformanceProducts } from '@/components/seller/PerformanceProducts';
import { PerformanceSales } from '@/components/seller/PerformanceSales';
import { Card, Loading, PillButton, PillRow, TabButton } from '@/components/seller/SellerUi';

export default function SellerPerformancePage() {
  const { hasRole, loading } = useRole();
  const [tab, setTab] = useState<'sales' | 'product'>('sales');
  const [periodId, setPeriodId] = useState<PerformancePeriodId>('today');
  const [opened] = useState(() => new Date());
  const [day, setDay] = useState(() => jakartaDate(opened));

  if (loading) return <Loading />;
  if (!hasRole('operations', 'marketing', 'finance')) return <p>Halaman ini khusus staf yang mengelola penjualan.</p>;
  const period = performancePeriod(periodId, day, opened);
  const clock = opened.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Performa toko</h1>
      <div role="tablist" aria-label="Jenis performa" className="-mx-3 -mt-3 flex bg-white lg:mx-0 lg:mt-0 lg:rounded-xl">
        <TabButton active={tab === 'sales'} onClick={() => setTab('sales')}>Penjualan</TabButton>
        <TabButton active={tab === 'product'} onClick={() => setTab('product')}>Produk</TabButton>
      </div>
      <Card label="Periode">
        <div className="mb-3 flex items-baseline justify-between gap-3 text-sm">
          <h2 className="font-semibold text-neutral-900">Periode data</h2>
          <span className="text-xs text-neutral-600">{formatPeriod(period)}{periodId === 'today' && ` · s.d. ${clock} WIB`}</span>
        </div>
        <div className="px-3 -mx-3"><PillRow label="Pilih periode">
          {PERFORMANCE_PERIODS.map((p) => <PillButton key={p.id} active={periodId === p.id} onClick={() => setPeriodId(p.id)}>{p.label}</PillButton>)}
        </PillRow></div>
        {periodId === 'day' && (
          <label className="mt-3 flex items-center justify-between gap-3 text-sm text-neutral-700">Pilih tanggal
            <input type="date" value={day} max={jakartaDate(opened)} onChange={(event) => { if (event.target.value) setDay(event.target.value); }} className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-neutral-900" />
          </label>
        )}
      </Card>
      {tab === 'sales' ? <PerformanceSales period={period} /> : <PerformanceProducts period={period} />}
    </div>
  );
}

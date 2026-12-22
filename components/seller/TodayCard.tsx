'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { useTodayFinancials } from '@/lib/data/stats';
import { jakartaDate } from '@/lib/seller/financePeriod';
import { change, previousPeriod, salesFigures } from '@/lib/seller/performance';
import { formatRupiah } from '@/lib/format';

export function changeText(value: number | null) {
  if (value === null) return '–';
  return `${value > 0 ? '▲' : value < 0 ? '▼' : ''} ${Math.abs(value).toLocaleString('id-ID')}%`.trim();
}

/** Sales paid today (WIB) next to all of yesterday. */
export function TodayCard({ showMargin }: { showMargin: boolean }) {
  const [today] = useState(() => jakartaDate(new Date()));
  const period = { from: today, to: today };
  const now = usePaidOrdersInPeriod(period, true);
  const before = usePaidOrdersInPeriod(previousPeriod(period), true);
  const current = now.orders && salesFigures(now.orders);
  const previous = before.orders && salesFigures(before.orders);
  const { data: margin } = useTodayFinancials(showMargin);
  const tiles = [
    { label: 'Penjualan', value: current && formatRupiah(current.sales), delta: current && change(current.sales, previous?.sales) },
    { label: 'Pesanan', value: current?.orders.toLocaleString('id-ID'), delta: current && change(current.orders, previous?.orders) },
    { label: 'Pembeli', value: current?.buyers.toLocaleString('id-ID'), delta: current && change(current.buyers, previous?.buyers) },
  ];
  return (
    <section aria-label="Penjualan hari ini" className="rounded-xl bg-white p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-neutral-900">Hari ini</h2>
        <Link href="/seller/performance" className="text-sm text-neutral-600">Lihat performa ›</Link>
      </div>
      {now.error ? <p role="alert" className="mt-2 text-sm text-red-800">{now.error}</p> : (
        <dl className="mt-3 grid grid-cols-[1.4fr_1fr_1fr] gap-3">
          {tiles.map((tile) => (
            <div key={tile.label}>
              <dt className="text-xs text-neutral-600">{tile.label}</dt>
              <dd className="mt-0.5 truncate text-lg font-semibold text-neutral-900">{tile.value ?? '–'}</dd>
              <dd className="text-[11px] text-neutral-600">vs kemarin {changeText(tile.delta ?? null)}</dd>
            </div>
          ))}
        </dl>
      )}
      {showMargin && margin && (
        <p className="mt-3 border-t border-neutral-100 pt-3 text-xs text-neutral-600">
          Penjualan barang dikurangi modal: <strong className="font-semibold text-neutral-900">{formatRupiah(margin.net_profit)}</strong>. Menurut tanggal UTC, sebelum diskon, ongkir, biaya Midtrans, dan retur.
        </p>
      )}
    </section>
  );
}

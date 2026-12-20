'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  CHANNEL_LABELS, formatRate, rate, sumTraffic, topProducts, trafficDay, type ProductTraffic, type TrafficDay,
} from '@/lib/seller/traffic';

// Visits and the buying funnel for the same UTC dates as the sales chart.
export function TrafficReport({ dates, ordersByDate }: { dates: string[]; ordersByDate: Record<string, number> }) {
  const [days, setDays] = useState<TrafficDay[] | null>(null);
  const [products, setProducts] = useState<Array<ProductTraffic & { name: string }>>([]);
  const [error, setError] = useState('');
  const key = dates.join(',');

  useEffect(() => {
    let active = true;
    const list = key.split(',');
    Promise.all(list.map(async (date) => {
      const ref = doc(db, 'zarqa_traffic_daily', date);
      const [day, rows] = await Promise.all([
        getDoc(ref),
        getDocs(query(collection(ref, 'products'), orderBy('views', 'desc'), limit(10))),
      ]);
      return {
        day: day.data(),
        rows: rows.docs.map((r) => ({ productId: r.id, views: Number(r.data().views ?? 0), cart_adds: Number(r.data().cart_adds ?? 0) })),
      };
    })).then(async (result) => {
      const top = topProducts(result.flatMap((r) => r.rows), 5);
      const names = await Promise.all(top.map(async (p) => {
        const snap = await getDoc(doc(db, 'products', p.productId)).catch(() => null);
        return String(snap?.data()?.name ?? 'Produk tidak ditemukan');
      }));
      if (!active) return;
      setDays(result.map((r, i) => trafficDay(list[i], r.day, 0)));
      setProducts(top.map((p, i) => ({ ...p, name: names[i] })));
    }).catch(() => { if (active) setError('Data kunjungan belum dapat dimuat.'); });
    return () => { active = false; };
  }, [key]);

  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>;
  if (!days) return <p role="status" className="text-sm text-neutral-600">Memuat kunjungan…</p>;

  const withOrders = days.map((d) => ({ ...d, orders: ordersByDate[d.date] ?? 0 }));
  const total = sumTraffic(withOrders);
  const steps = [
    { label: 'Sesi kunjungan', value: total.sessions },
    { label: 'Melihat produk', value: total.product_views },
    { label: 'Menambah ke keranjang', value: total.cart_adds },
    { label: 'Membuka checkout', value: total.checkouts },
    { label: 'Pesanan lunas', value: total.orders },
  ];
  const sources = Object.entries(total.sources).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-neutral-900">Kunjungan dan konversi</h2>
          <p className="text-sm text-neutral-700">Konversi: <strong>{formatRate(rate(total.orders, total.sessions))}</strong> dari sesi menjadi pesanan lunas</p>
        </div>
        <p className="mt-1 text-xs text-neutral-600">Setiap langkah dihitung sekali per sesi browser per tanggal. Tanpa data pribadi pembeli.</p>
        <ol className="mt-4 space-y-2">
          {steps.map((step, index) => (
            <li key={step.label} className="grid grid-cols-[10rem_1fr_4.5rem] items-center gap-2 text-sm sm:grid-cols-[12rem_1fr_5rem]">
              <span className="text-neutral-800">{step.label}</span>
              <span className="h-3 rounded bg-neutral-100" aria-hidden="true">
                <span className="block h-3 rounded bg-accent" style={{ width: `${total.sessions ? Math.min(100, (step.value / total.sessions) * 100) : 0}%` }} />
              </span>
              <span className="text-right font-semibold text-neutral-900">
                {step.value.toLocaleString('id-ID')}
                {index > 0 && <span className="block text-[11px] font-normal text-neutral-600">{formatRate(rate(step.value, steps[index - 1].value))}</span>}
              </span>
            </li>
          ))}
        </ol>
        {total.sessions === 0 && <p className="mt-3 text-sm text-neutral-700">Belum ada kunjungan tercatat pada tanggal ini.</p>}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <h2 className="font-semibold text-neutral-900">Sumber kunjungan</h2>
          {sources.length ? (
            <ul className="mt-3 divide-y divide-neutral-200 text-sm">
              {sources.map(([channel, count]) => (
                <li key={channel} className="flex justify-between py-2">
                  <span>{CHANNEL_LABELS[channel] ?? channel}</span>
                  <span className="font-semibold">{count.toLocaleString('id-ID')} <span className="font-normal text-neutral-600">({formatRate(rate(count, total.sessions))})</span></span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-neutral-700">Belum ada sumber tercatat.</p>}
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <h2 className="font-semibold text-neutral-900">Produk paling banyak dilihat</h2>
          {products.length ? (
            <ol className="mt-3 divide-y divide-neutral-200 text-sm">
              {products.map((p) => (
                <li key={p.productId} className="flex justify-between gap-3 py-2">
                  <Link href={`/seller/products/${p.productId}/edit`} className="truncate text-accent underline">{p.name}</Link>
                  <span className="shrink-0 text-right">{p.views.toLocaleString('id-ID')} sesi · {formatRate(rate(p.cart_adds, p.views))} ke keranjang</span>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-neutral-700">Belum ada produk dilihat.</p>}
        </div>
      </div>
    </div>
  );
}

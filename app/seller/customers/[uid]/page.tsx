'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { useCustomerDetail } from '@/lib/data/customers';
import { SEGMENT_HELP, SEGMENT_LABEL, averageOrder, segmentOf } from '@/lib/seller/customerSegments';
import { useRole } from '@/lib/auth/useRole';

const rupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const date = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium' }) : '—');

export default function SellerCustomerPage({ params }: { params: Promise<{ uid: string }> }) {
  const { loading, hasRole } = useRole();
  const { uid } = use(params);
  const { summary, orders, error } = useCustomerDetail(uid);
  const [nowMs] = useState(() => Date.now());

  if (loading) return <p role="status">Memuat akses…</p>;
  if (!hasRole('customer_support', 'operations')) return <p role="alert">Akses profil pelanggan dibatasi.</p>;
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (summary === undefined) return <p role="status" className="text-sm text-neutral-500">Memuat pelanggan…</p>;
  const segment = summary ? segmentOf(summary, nowMs) : null;

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <Link href="/seller/customers" className="text-sm underline">← Pelanggan</Link>
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">{summary?.name || 'Pelanggan'}</h1>
        <p className="text-sm text-neutral-600">{summary ? [summary.city, summary.phone].filter(Boolean).join(' · ') : 'Belum ada pesanan dibayar.'}</p>
      </div>
      {summary && segment && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Segmen', SEGMENT_LABEL[segment], SEGMENT_HELP[segment]],
            ['Pesanan dibayar', String(summary.paidOrders), `${summary.returns} pengajuan retur`],
            ['Total belanja', rupiah(summary.totalSpent), `Rata-rata ${rupiah(averageOrder(summary.totalSpent, summary.paidOrders))}`],
            ['Pertama / terakhir', date(summary.firstPaidMs), date(summary.lastPaidMs)],
          ].map(([label, value, note]) => (
            <div key={label} className="rounded-lg border border-neutral-200 bg-white p-3">
              <dt className="text-xs text-neutral-500">{label}</dt>
              <dd className="text-base font-semibold text-neutral-900">{value}</dd>
              <dd className="text-xs text-neutral-500">{note}</dd>
            </div>
          ))}
        </dl>
      )}
      <h2 className="text-sm font-semibold text-neutral-900">Pesanan terbaru</h2>
      {orders && orders.length === 0 && <p className="text-sm text-neutral-600">Belum ada pesanan.</p>}
      {orders && orders.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/seller/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-neutral-50">
                <span className="font-medium text-neutral-900">{o.id}</span>
                <span className="text-neutral-600">{o.status}{o.returnStatus ? ` · retur ${o.returnStatus}` : ''}</span>
                <span className="text-neutral-900">{rupiah(o.total)}</span>
                <span className="text-xs text-neutral-500">{date(o.createdMs)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

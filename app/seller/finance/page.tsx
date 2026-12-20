'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FinanceCsvButton } from '@/components/seller/FinanceCsvButton';
import { useRole } from '@/lib/auth/useRole';
import { useFinanceSummary, usePaidOrders, type FinanceTotals } from '@/lib/data/finance';
import { formatRupiah } from '@/lib/format';
import {
  MAX_DAILY_ROWS,
  MAX_PERIOD_DAYS,
  PERIOD_PRESETS,
  formatPeriod,
  parsePeriod,
  periodDays,
  presetPeriod,
  type FinancePeriod,
} from '@/lib/seller/financePeriod';

function periodHref(period: FinancePeriod) {
  return `/seller/finance?from=${period.from}&to=${period.to}`;
}

function TotalsTable({ title, totals, note }: { title: string; totals: FinanceTotals; note: string }) {
  const rows: Array<[string, number]> = [
    ['Penjualan barang', totals.subtotal],
    ['Diskon voucher', totals.discount ? -totals.discount : 0],
    ['Potongan paket hemat', totals.bundleDiscount ? -totals.bundleDiscount : 0],
    ['Potongan poin', totals.pointsDiscount ? -totals.pointsDiscount : 0],
    ['Ongkir dibayar pembeli', totals.shipping],
    ['Total dibayar pembeli', totals.total],
  ];
  return (
    <section aria-label={title} className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-neutral-900">{title}</h2>
        <span className="text-neutral-600">{totals.orders.toLocaleString('id-ID')} pesanan</span>
      </div>
      <dl className="grid gap-1">
        {rows.map(([label, value], index) => (
          <div key={label} className={`flex justify-between gap-2 ${index === rows.length - 1 ? 'border-t border-neutral-200 pt-1 font-semibold' : ''}`}>
            <dt className="text-neutral-700">{label}</dt>
            <dd className="tabular-nums text-neutral-900">{formatRupiah(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-neutral-500">{note}</p>
    </section>
  );
}

function FinanceContent({ period }: { period: FinancePeriod }) {
  const router = useRouter();
  const { hasRole, loading } = useRole();
  const isOwner = hasRole('finance');
  const { summary, error } = useFinanceSummary(period, isOwner);
  const orders = usePaidOrders(period, isOwner);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [rangeError, setRangeError] = useState('');

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  function applyRange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = parsePeriod(new URLSearchParams({ from, to }), new Date());
    if (!next) {
      setRangeError(`Pilih rentang sampai hari ini, paling panjang ${MAX_PERIOD_DAYS} hari.`);
      return;
    }
    setRangeError('');
    router.push(periodHref(next));
  }

  const net = summary ? summary.paid.total - summary.cancelledAfterPayment.total : 0;

  return (
    <section className="mx-auto grid max-w-4xl gap-4">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Ringkasan keuangan</h1>
        <p className="text-sm text-neutral-600">
          {formatPeriod(period)} · tanggal WIB. Pesanan dihitung pada hari pembayarannya dikonfirmasi.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {PERIOD_PRESETS.map((preset) => {
          const target = presetPeriod(preset.id, new Date());
          const active = target.from === period.from && target.to === period.to;
          return (
            <Link key={preset.id} href={periodHref(target)} aria-current={active ? 'page' : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 text-neutral-800'}`}>
              {preset.label}
            </Link>
          );
        })}
        <form onSubmit={applyRange} className="flex flex-wrap items-end gap-2 text-sm text-neutral-700">
          <label className="grid gap-1">Dari
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setRangeError(''); }}
              className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-neutral-900" />
          </label>
          <label className="grid gap-1">Sampai
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setRangeError(''); }}
              className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-neutral-900" />
          </label>
          <button type="submit" className="rounded-md border border-neutral-300 px-3 py-1.5 font-medium">Terapkan</button>
        </form>
      </div>
      {rangeError && <p role="alert" className="text-sm text-red-700">{rangeError}</p>}

      {error ? (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      ) : !summary ? (
        <p role="status" className="text-neutral-500">Menghitung ringkasan…</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <TotalsTable title="Pesanan lunas" totals={summary.paid}
              note="Semua pesanan yang pembayarannya dikonfirmasi pada periode ini, termasuk yang kemudian dibatalkan." />
            <TotalsTable title="Lunas lalu dibatalkan" totals={summary.cancelledAfterPayment}
              note="Uang yang perlu dikembalikan manual lewat dashboard Midtrans. Refund dari retur tercatat per pengajuan retur." />
          </div>
          <p className="rounded-lg border border-neutral-200 bg-white p-4 text-sm">
            <span className="font-semibold text-neutral-900">Bersih setelah pembatalan: {formatRupiah(net)}</span>
            <span className="mt-1 block text-xs text-neutral-500">
              Belum dikurangi biaya Midtrans, ongkir yang dibayar ke kurir, HPP, refund retur, atau pajak.
            </span>
          </p>
          {summary.daily ? (
            <table className="w-full rounded-lg border border-neutral-200 bg-white text-sm">
              <caption className="p-3 text-left font-semibold text-neutral-900">Per hari</caption>
              <thead><tr className="border-b border-neutral-200 text-left text-neutral-600">
                <th className="p-2">Tanggal</th><th className="p-2 text-right">Pesanan</th><th className="p-2 text-right">Total dibayar</th>
              </tr></thead>
              <tbody>
                {summary.daily.map((row) => (
                  <tr key={row.day} className="border-b border-neutral-100">
                    <td className="p-2">
                      <Link className="underline" href={periodHref({ from: row.day, to: row.day })}>{formatPeriod({ from: row.day, to: row.day })}</Link>
                    </td>
                    <td className="p-2 text-right tabular-nums">{row.orders.toLocaleString('id-ID')}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(row.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-neutral-500">
              Rincian per hari tersedia untuk periode sampai {MAX_DAILY_ROWS} hari; periode ini {periodDays(period)} hari.
            </p>
          )}
        </>
      )}

      <section aria-label="Pesanan pada periode ini" className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-neutral-900">Pesanan pada periode ini</h2>
          <FinanceCsvButton period={period} />
        </div>
        {orders.error && <p role="alert" className="text-sm text-red-700">{orders.error}</p>}
        {orders.orders.length === 0 && !orders.loading && !orders.error ? (
          <p className="text-sm text-neutral-600">Belum ada pesanan lunas pada periode ini.</p>
        ) : (
          <table className="w-full rounded-lg border border-neutral-200 bg-white text-sm">
            <thead><tr className="border-b border-neutral-200 text-left text-neutral-600">
              <th className="p-2">Pesanan</th><th className="p-2">Dibayar</th><th className="p-2 text-right">Barang</th>
              <th className="p-2 text-right">Potongan</th><th className="p-2 text-right">Ongkir</th><th className="p-2 text-right">Total</th>
            </tr></thead>
            <tbody>
              {orders.orders.map((order) => {
                const paidAt = order.payment.paid_at as unknown as { toDate?: () => Date } | undefined;
                return (
                  <tr key={order.id} className="border-b border-neutral-100">
                    <td className="p-2">
                      <Link className="break-all underline" href={`/seller/orders/${encodeURIComponent(order.id)}`}>{order.id}</Link>
                      {order.status === 'cancelled' && <span className="ml-1 text-xs text-red-700">dibatalkan</span>}
                    </td>
                    <td className="p-2 text-neutral-600">
                      {paidAt?.toDate ? paidAt.toDate().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) : '—'}
                    </td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(order.financials.subtotal)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(-((order.financials.discount ?? 0) + (order.financials.bundle_discount ?? 0) + (order.financials.points_discount ?? 0)))}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(order.financials.shipping_fee)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(order.financials.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!orders.done && orders.orders.length > 0 && (
          <button type="button" onClick={orders.loadMore} disabled={orders.loading}
            className="justify-self-start rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
            {orders.loading ? 'Memuat…' : 'Muat lebih banyak'}
          </button>
        )}
      </section>
    </section>
  );
}

function FinanceFromUrl() {
  const searchParams = useSearchParams();
  const period = parsePeriod(searchParams, new Date()) ?? presetPeriod('month', new Date());
  return <FinanceContent key={`${period.from}:${period.to}`} period={period} />;
}

export default function SellerFinancePage() {
  return <Suspense fallback={<p role="status" className="text-neutral-500">Memuat ringkasan...</p>}><FinanceFromUrl /></Suspense>;
}

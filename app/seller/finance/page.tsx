'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FinanceCsvButton } from '@/components/seller/FinanceCsvButton';
import { useRole } from '@/lib/auth/useRole';
import { usePaidOrders } from '@/lib/data/finance';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { useFinanceEntries } from '@/lib/data/financeEntries';
import { usePayouts } from '@/lib/data/payouts';
import { entryTotals } from '@/lib/seller/financeEntries';
import { payoutTotals } from '@/lib/seller/payouts';
import { summarizePaidOrders, type FinanceTotals } from '@/lib/seller/financeSummary';
import { Card, ErrorNote, RowLink } from '@/components/seller/SellerUi';
import { Banknote, Coins, Landmark, PiggyBank, ReceiptText, ScrollText, Wallet } from 'lucide-react';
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
    ['Voucher ongkir', totals.shippingDiscount ? -totals.shippingDiscount : 0],
    ['Potongan paket hemat', totals.bundleDiscount ? -totals.bundleDiscount : 0],
    ['Potongan poin', totals.pointsDiscount ? -totals.pointsDiscount : 0],
    ['Ongkir dibayar pembeli', totals.shipping],
    ...(totals.codFee ? [['Biaya penanganan COD', totals.codFee] as [string, number]] : []),
    ['Total dibayar pembeli', totals.total],
  ];
  return (
    <section aria-label={title} className="grid gap-2 rounded-xl bg-white p-4 text-sm">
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

function FinanceContent({ period, detailed }: { period: FinancePeriod; detailed: boolean }) {
  const router = useRouter();
  const { hasRole, loading } = useRole();
  const isOwner = hasRole('finance');
  const report = usePaidOrdersInPeriod(period, isOwner);
  const summary = report.orders && summarizePaidOrders(report.orders, period);
  const orders = usePaidOrders(period, isOwner);
  const entries = useFinanceEntries(period, isOwner);
  const payouts = usePayouts(period, isOwner);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [rangeError, setRangeError] = useState('');

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;

  function applyRange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = parsePeriod(new URLSearchParams({ from, to }), new Date());
    if (!next) {
      setRangeError(`Pilih rentang sampai hari ini, paling panjang ${MAX_PERIOD_DAYS} hari.`);
      return;
    }
    setRangeError('');
    router.push(`${periodHref(next)}&rinci=1`);
  }

  const net = summary ? summary.paid.total - summary.cancelledAfterPayment.total : 0;
  const costs = entries.data && payouts.data && entryTotals(entries.data);
  const costRows: Array<[string, number]> = costs ? [
    ['Refund ke pembeli', costs.refund], ['Biaya Midtrans', costs.gateway_fee + payoutTotals(payouts.data!).fee],
    ['Ongkir ke kurir', costs.courier], ['Biaya lain', costs.other],
  ] : [];

  return (
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-3">
      <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Uang</h1>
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
      </div>
      <Card label="Penjualan bersih">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-neutral-700">Penjualan bersih</p>
          <Link href="/seller/finance/transactions" className="flex items-center gap-1.5 text-sm text-accent"><ReceiptText size={16} aria-hidden="true" />Riwayat transaksi</Link>
        </div>
        <p className="mt-1 text-3xl font-semibold text-neutral-900">{summary ? formatRupiah(net) : '–'}</p>
        <p className="mt-1 text-xs text-neutral-600">{formatPeriod(period)}, setelah pembatalan.</p>
        {summary && costs && (
          <dl className="mt-3 grid gap-1 border-t border-neutral-100 pt-3 text-sm">
            {costRows.map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-neutral-700">{label}</dt><dd className="tabular-nums text-neutral-900">{formatRupiah(value ? -value : 0)}</dd></div>)}
            <div className="flex justify-between gap-2 border-t border-neutral-200 pt-1 font-semibold"><dt>Setelah biaya yang dicatat</dt><dd className="tabular-nums">{formatRupiah(net - costRows.reduce((n, [, value]) => n + value, 0))}</dd></div>
          </dl>
        )}
        {(entries.isError || payouts.isError) && <p role="alert" className="mt-2 text-xs text-red-700">Catatan biaya belum dapat dimuat.</p>}
        <p className="mt-2 text-xs text-neutral-600">Biaya hanya berisi yang sudah kamu catat. Modal barang dan pajak belum dikurangi.</p>
        <p className="mt-3 rounded-md bg-neutral-100 px-3 py-2 text-xs text-neutral-700">Dana disimpan dan dicairkan oleh Midtrans ke rekening yang terdaftar di sana, bukan oleh ZARQA.{summary && summary.paid.codTotal > 0 && ` ${formatRupiah(summary.paid.codTotal)} dari pesanan COD dicairkan oleh Biteship.`}</p>
      </Card>
      <Card label="Alat keuangan" className="py-1">
        <RowLink href="/seller/finance/balance" icon={<PiggyBank size={20} />} title="Saldo toko" detail="Uang yang belum masuk rekening" />
        <RowLink href="/seller/finance/costs" icon={<Coins size={20} />} title="Pengeluaran" detail="Refund, biaya Midtrans, dan ongkir kurir" />
        <RowLink href="/seller/orders?tab=cancelled&sub=refund" icon={<ScrollText size={20} />} title="Dana perlu dikembalikan" detail="Refund yang diproses atau perlu ditransfer" />
      </Card>
      <details className="rounded-xl bg-white px-4">
        <summary className="min-h-12 cursor-pointer py-3 text-sm font-semibold text-neutral-900">Lanjutan</summary>
        <RowLink href="/seller/finance/income" icon={<Wallet size={20} />} title="Penghasilan pesanan" detail="Yang masih berjalan dan yang sudah selesai" />
        <RowLink href="/seller/finance/payouts" icon={<Banknote size={20} />} title="Pencairan dana" detail="Catatan dana Midtrans yang masuk rekening" />
        <RowLink href="/seller/payments" icon={<Landmark size={20} />} title="Rekonsiliasi pembayaran" detail="Catatan pembayaran yang perlu ditinjau" />
      </details>
      <details open={detailed} className="group">
        <summary className="min-h-12 cursor-pointer rounded-xl bg-white px-4 py-3 text-sm font-semibold text-neutral-900">Rincian lengkap dan unduh data</summary>
        <div className="mt-3 grid grid-cols-1 gap-3">
      <p className="px-1 text-sm text-neutral-600">
        {formatPeriod(period)} · tanggal WIB. Pesanan dihitung pada hari pembayarannya dikonfirmasi.
      </p>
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
      {rangeError && <p role="alert" className="text-sm text-red-700">{rangeError}</p>}

      {report.error ? (
        <ErrorNote onRetry={() => { void report.refetch(); }}>{report.error}</ErrorNote>
      ) : !summary ? (
        <p role="status" className="text-neutral-500">Menghitung ringkasan…</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <TotalsTable title="Pesanan lunas" totals={summary.paid}
              note="Semua pesanan yang pembayarannya dikonfirmasi pada periode ini, termasuk yang kemudian dibatalkan." />
            <TotalsTable title="Lunas lalu dibatalkan" totals={summary.cancelledAfterPayment}
              note="Dana pesanan batal dikembalikan otomatis atau lewat transfer. Refund retur tercatat sendiri di Refund dan biaya." />
          </div>
          {periodDays(period) <= MAX_DAILY_ROWS ? (
            <table className="w-full rounded-xl bg-white text-sm">
              <caption className="p-3 text-left font-semibold text-neutral-900">Per hari</caption>
              <thead><tr className="border-b border-neutral-200 text-left text-neutral-600">
                <th className="p-2">Tanggal</th><th className="p-2 text-right">Pesanan</th><th className="p-2 text-right">Total dibayar</th>
              </tr></thead>
              <tbody>
                {summary.daily.map((row) => (
                  <tr key={row.day} className="border-b border-neutral-100">
                    <td className="p-2">
                      <Link className="underline" href={`${periodHref({ from: row.day, to: row.day })}&rinci=1`}>{formatPeriod({ from: row.day, to: row.day })}</Link>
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
          <div className="overflow-x-auto rounded-xl bg-white"><table className="w-full min-w-[40rem] text-sm">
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
                    <td className="p-2 text-right tabular-nums">{formatRupiah(-((order.financials.discount ?? 0) + (order.financials.shipping_discount ?? 0) + (order.financials.bundle_discount ?? 0) + (order.financials.points_discount ?? 0)))}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(order.financials.shipping_fee)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupiah(order.financials.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
        {!orders.done && orders.orders.length > 0 && (
          <button type="button" onClick={orders.loadMore} disabled={orders.loading}
            className="justify-self-start rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
            {orders.loading ? 'Memuat…' : 'Muat lebih banyak'}
          </button>
        )}
      </section>
        </div>
      </details>
    </section>
  );
}

function FinanceFromUrl() {
  const searchParams = useSearchParams();
  const period = parsePeriod(searchParams, new Date()) ?? presetPeriod('month', new Date());
  return <FinanceContent key={`${period.from}:${period.to}`} period={period} detailed={searchParams.has('rinci')} />;
}

export default function SellerFinancePage() {
  return <Suspense fallback={<p role="status" className="text-neutral-500">Memuat ringkasan...</p>}><FinanceFromUrl /></Suspense>;
}

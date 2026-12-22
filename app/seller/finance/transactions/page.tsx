'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, ReceiptText } from 'lucide-react';
import { useRole } from '@/lib/auth/useRole';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { toEpochSeconds } from '@/lib/firestoreTime';
import { PERIOD_PRESETS, formatPeriod, presetPeriod, type PeriodPreset } from '@/lib/seller/financePeriod';
import { formatRupiah } from '@/lib/format';
import { Card, EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

const PAGE = 30;
const select = 'min-h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900';

export default function SellerTransactionsPage() {
  const { hasRole, loading } = useRole();
  const allowed = hasRole('finance');
  const [opened] = useState(() => new Date());
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const [kind, setKind] = useState<'all' | 'kept' | 'cancelled'>('all');
  const [shown, setShown] = useState(PAGE);
  const period = presetPeriod(preset, opened);
  const { orders, error, refetch } = usePaidOrdersInPeriod(period, allowed);

  if (loading) return <Loading />;
  if (!allowed) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;
  const rows = orders?.filter((o) => kind === 'all' || (o.status === 'cancelled') === (kind === 'cancelled')).reverse();

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Riwayat transaksi</h1>
      <div className="flex gap-2">
        <label className="flex-1"><span className="sr-only">Periode</span>
          <select value={preset} onChange={(event) => { setPreset(event.target.value as PeriodPreset); setShown(PAGE); }} className={select}>
            {PERIOD_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select></label>
        <label className="flex-1"><span className="sr-only">Jenis transaksi</span>
          <select value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setShown(PAGE); }} className={select}>
            <option value="all">Semua transaksi</option><option value="kept">Pembayaran diterima</option><option value="cancelled">Perlu dikembalikan</option>
          </select></label>
      </div>
      {error ? <ErrorNote onRetry={() => { void refetch(); }}>{error}</ErrorNote> : !rows ? <Loading>Memuat transaksi…</Loading> : rows.length === 0 ? <EmptyState title="Belum ada transaksi">{formatPeriod(period)}</EmptyState> : (
        <Card label="Transaksi" className="py-1">
          <ul>
            {rows.slice(0, shown).map((order) => {
              const paidAt = toEpochSeconds(order.payment.paid_at);
              return (
                <li key={order.id} className="border-b border-neutral-100 last:border-b-0">
                  <Link href={`/seller/orders/${encodeURIComponent(order.id)}`} className="flex items-center gap-3 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><ReceiptText size={18} aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate text-neutral-900">Pembayaran {order.payment.method === 'cod' && 'COD '}dari {order.shipping.customer_name}</span>
                      <span className="block truncate font-mono text-xs text-neutral-600">{order.id}</span>
                      <span className="block text-xs text-neutral-600">{paidAt ? new Date(paidAt * 1000).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '–'}</span>
                    </span>
                    <span className="shrink-0 text-right text-sm"><strong className="font-semibold text-accent">+{formatRupiah(order.financials.total)}</strong>
                      <span className={`block text-xs ${order.status === 'cancelled' ? 'text-red-700' : 'text-neutral-600'}`}>{order.status === 'cancelled' ? 'Perlu dikembalikan' : 'Diterima'}</span></span>
                    <ChevronRight size={16} className="shrink-0 text-neutral-400" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
          {rows.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full py-3 text-sm font-medium text-accent">Muat lebih banyak</button>}
        </Card>
      )}
    </div>
  );
}

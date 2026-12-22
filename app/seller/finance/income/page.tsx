'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { OPEN_INCOME_LIMIT, useOpenIncome } from '@/lib/data/income';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { performancePeriod } from '@/lib/seller/performance';
import { formatRupiah } from '@/lib/format';
import type { Order } from '@/lib/types/order';
import { Card, EmptyState, ErrorNote, Loading, TabButton, Thumb } from '@/components/seller/SellerUi';

const PAGE = 25;

function IncomeRow({ order }: { order: Order }) {
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <li className="border-b border-neutral-100 last:border-b-0">
      <Link href={`/seller/orders/${encodeURIComponent(order.id)}`} className="flex gap-3 py-3">
        <Thumb src={order.items[0]?.image} size={64} overlay={units > 1 ? `${units} barang` : undefined} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex justify-between gap-3"><span className="truncate text-neutral-900">{order.items[0]?.name}</span><strong className="shrink-0 font-semibold text-neutral-900">{formatRupiah(order.financials.total)}</strong></span>
          <span className="block truncate text-neutral-600">Pembeli: {order.shipping.customer_name}</span>
          <span className="block text-xs text-neutral-600">{order.payment.status === 'cod' ? 'COD, uang belum diterima kurir' : order.status === 'completed' ? 'Pesanan selesai' : order.status === 'shipped' ? 'Menunggu pembeli menyelesaikan pesanan' : 'Menunggu dikirim'}</span>
        </span>
      </Link>
    </li>
  );
}

export default function SellerIncomePage() {
  const { hasRole, loading } = useRole();
  const allowed = hasRole('finance');
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [shown, setShown] = useState(PAGE);
  const [period] = useState(() => performancePeriod('30d', '', new Date()));
  const open = useOpenIncome(allowed);
  const done = usePaidOrdersInPeriod(period, allowed && tab === 'done');

  if (loading) return <Loading />;
  if (!allowed) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;

  const orders = tab === 'open' ? open.data?.orders : done.orders?.filter((o) => o.status === 'completed').reverse();
  const error = tab === 'open' ? (open.isError ? 'Data pesanan belum dapat dimuat.' : '') : done.error;
  const total = orders?.reduce((sum, order) => sum + order.financials.total, 0);
  const pick = (next: 'open' | 'done') => { setTab(next); setShown(PAGE); };

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Penghasilan</h1>
      <div role="tablist" aria-label="Status penghasilan" className="-mx-3 -mt-3 flex bg-white lg:mx-0 lg:mt-0 lg:rounded-xl">
        <TabButton active={tab === 'open'} onClick={() => pick('open')}>Masih berjalan</TabButton>
        <TabButton active={tab === 'done'} onClick={() => pick('done')}>Sudah selesai</TabButton>
      </div>
      <Card label="Total">
        <p className="text-sm text-neutral-700">Total</p>
        <p className="text-3xl font-semibold text-neutral-900">{total === undefined ? '–' : formatRupiah(total)}</p>
        <p className="mt-1 text-xs text-neutral-600">
          {tab === 'open' ? `Pesanan dibayar dan COD yang belum selesai${open.data?.more ? `, ${OPEN_INCOME_LIMIT} terbaru` : ''}.` : 'Pesanan selesai yang dibayar dalam 30 hari terakhir.'} Termasuk ongkir, sebelum biaya Midtrans dan COD.
        </p>
      </Card>
      {error ? <ErrorNote onRetry={() => { void (tab === 'open' ? open.refetch() : done.refetch()); }}>{error}</ErrorNote> : !orders ? <Loading /> : orders.length === 0
        ? <EmptyState title={tab === 'open' ? 'Tidak ada pesanan berjalan' : 'Belum ada pesanan selesai'} /> : (
          <Card label="Daftar pesanan" className="py-1">
            <ul>{orders.slice(0, shown).map((order) => <IncomeRow key={order.id} order={order} />)}</ul>
            {orders.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full py-3 text-sm font-medium text-accent">Muat lebih banyak</button>}
          </Card>
        )}
    </div>
  );
}

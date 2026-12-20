'use client';

import Link from 'next/link';
import { useRole } from '@/lib/auth/useRole';
import { useTodayFinancials, useTodayStats } from '@/lib/data/stats';
import { StatTile } from '@/components/seller/StatTile';
import { LowStockCard } from '@/components/seller/LowStockCard';
import { useDashboardQueueCounts } from '@/lib/data/queueCounts';
import { DASHBOARD_ORDER_QUEUES, orderQueueHref, queueCountLabel } from '@/lib/seller/dashboardQueues';

export default function SellerDashboardPage() {
  const { hasRole } = useRole();
  const canOrders = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'customer_support', 'returns_manager', 'finance');
  const canReturns = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'returns_manager');
  const canStats = hasRole('operations', 'marketing', 'finance');
  const canFinance = hasRole('finance');
  const canStock = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager');
  const counts = useDashboardQueueCounts(canOrders, canReturns);
  const { data: stats } = useTodayStats(canStats);
  // `enabled: isOwner` keeps private HPP-derived figures out of staff reads.
  const { data: financials } = useTodayFinancials(canFinance);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-neutral-900">Ringkasan pesanan tanggal ini</h1>
      <p className="text-sm text-neutral-600">
        Tanggal mengikuti UTC saat pesanan dibuat. Angka bertambah setelah pembayaran lunas.
      </p>
      {canStats && <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatTile label="Total tagihan pesanan lunas" value={stats?.gmv ?? 0} isCurrency />
        <StatTile label="Pesanan lunas" value={stats?.orders_count ?? 0} />
        {canFinance && <StatTile label="Subtotal barang dikurangi HPP" value={financials?.net_profit ?? 0} isCurrency />}
      </div>}
      {canFinance && (
        <p className="text-xs text-neutral-500">
          Selisih subtotal dan HPP belum memperhitungkan diskon, ongkir, biaya provider, atau retur.
        </p>
      )}
      {canStock && <LowStockCard />}
      {(canOrders || canReturns || canFinance) && <section aria-labelledby="seller-tasks-title" className="space-y-3 pt-2">
        <div>
          <h2 id="seller-tasks-title" className="text-lg font-semibold text-neutral-900">Antrean kerja</h2>
          <p className="text-sm text-neutral-600">Jumlah dihitung saat halaman dibuka. Buka antrean untuk meninjau pesanan dan pengiriman.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {canOrders && DASHBOARD_ORDER_QUEUES.map((queue) => (
            <Link key={queue.id} prefetch={false} href={orderQueueHref(queue.filter)} className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <span className="font-semibold text-neutral-900">{queue.title}</span>
              <span className="mt-1 block text-2xl font-semibold text-neutral-900" aria-live="polite">{queueCountLabel(counts[queue.id])}</span>
              <span className="mt-1 block text-sm text-neutral-600">{queue.hint}</span>
            </Link>
          ))}
          {canReturns && <Link prefetch={false} href="/seller/returns" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Retur aktif</span>
            <span className="mt-1 block text-2xl font-semibold text-neutral-900" aria-live="polite">{queueCountLabel(counts.returns, 'retur')}</span>
            <span className="mt-1 block text-sm text-neutral-600">Periksa pengajuan dan keputusan stok.</span>
          </Link>}
          {canFinance && <Link prefetch={false} href="/seller/payments" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Pembayaran perlu ditinjau</span>
            <span className="mt-1 block text-sm text-neutral-600">Buka catatan rekonsiliasi pembayaran.</span>
          </Link>}
        </div>
      </section>}
      {!canOrders && !canReturns && !canStats && <p className="rounded-lg bg-white p-4 text-sm text-neutral-700">Pilih alat kerja Anda melalui menu seller.</p>}
    </div>
  );
}

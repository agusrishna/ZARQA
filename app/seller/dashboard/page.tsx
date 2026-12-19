'use client';

import Link from 'next/link';
import { useRole } from '@/lib/auth/useRole';
import { useTodayFinancials, useTodayStats } from '@/lib/data/stats';
import { StatTile } from '@/components/seller/StatTile';

export default function SellerDashboardPage() {
  const { isOwner } = useRole();
  const { data: stats } = useTodayStats();
  // `enabled: isOwner` keeps private HPP-derived figures out of staff reads.
  const { data: financials } = useTodayFinancials(isOwner);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-neutral-900">Ringkasan pesanan tanggal ini</h1>
      <p className="text-sm text-neutral-600">
        Tanggal mengikuti UTC saat pesanan dibuat. Angka bertambah setelah pembayaran lunas.
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatTile label="Total tagihan pesanan lunas" value={stats?.gmv ?? 0} isCurrency />
        <StatTile label="Pesanan lunas" value={stats?.orders_count ?? 0} />
        {isOwner && <StatTile label="Subtotal barang dikurangi HPP" value={financials?.net_profit ?? 0} isCurrency />}
      </div>
      {isOwner && (
        <p className="text-xs text-neutral-500">
          Selisih subtotal dan HPP belum memperhitungkan diskon, ongkir, biaya provider, atau retur.
        </p>
      )}
      <section aria-labelledby="seller-tasks-title" className="space-y-3 pt-2">
        <div>
          <h2 id="seller-tasks-title" className="text-lg font-semibold text-neutral-900">Antrean kerja</h2>
          <p className="text-sm text-neutral-600">Buka antrean sesuai status untuk meninjau pesanan dan pengiriman.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Link prefetch={false} href="/seller/orders?queue=payment_pending" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Menunggu pembayaran</span>
            <span className="mt-1 block text-sm text-neutral-600">Pantau pesanan yang belum lunas.</span>
          </Link>
          <Link prefetch={false} href="/seller/orders?queue=payment_paid" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Pembayaran lunas</span>
            <span className="mt-1 block text-sm text-neutral-600">Tinjau pesanan yang sudah dibayar.</span>
          </Link>
          <Link prefetch={false} href="/seller/orders?queue=shipping_ready" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Menunggu kurir</span>
            <span className="mt-1 block text-sm text-neutral-600">Pantau kiriman yang siap dijemput.</span>
          </Link>
          <Link prefetch={false} href="/seller/returns" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Retur aktif</span>
            <span className="mt-1 block text-sm text-neutral-600">Periksa pengajuan dan keputusan stok.</span>
          </Link>
          {isOwner && <Link prefetch={false} href="/seller/payments" className="rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="font-semibold text-neutral-900">Pembayaran perlu ditinjau</span>
            <span className="mt-1 block text-sm text-neutral-600">Buka catatan rekonsiliasi pembayaran.</span>
          </Link>}
        </div>
      </section>
    </div>
  );
}

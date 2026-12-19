'use client';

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
    </div>
  );
}

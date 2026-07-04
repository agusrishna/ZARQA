'use client';

import { useRole } from '@/lib/auth/useRole';
import { useTodayFinancials, useTodayStats } from '@/lib/data/stats';
import { StatTile } from '@/components/seller/StatTile';

export default function SellerDashboardPage() {
  const { isOwner } = useRole();
  const { data: stats } = useTodayStats();
  // `enabled: isOwner` means non-owners never issue this read at all —
  // net profit must not even be requested by a warehouse_manager session.
  const { data: financials } = useTodayFinancials(isOwner);

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-neutral-900">Dashboard — Hari Ini</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatTile label="GMV Hari Ini" value={stats?.gmv ?? 0} isCurrency />
        <StatTile label="Pesanan Baru" value={stats?.orders_count ?? 0} />
        {isOwner && <StatTile label="Laba Bersih" value={financials?.net_profit ?? 0} isCurrency />}
      </div>
    </div>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { DailyStats, DailyStatsFinancials } from '@/lib/types/stats';

function todayId(): string {
  return new Date().toISOString().slice(0, 10);
}

const EMPTY_STATS: DailyStats = { date: todayId(), gmv: 0, orders_count: 0, items_sold: 0, updatedAt: 0 };
const EMPTY_FINANCIALS: DailyStatsFinancials = { date: todayId(), net_profit: 0, total_hpp: 0, updatedAt: 0 };

export function useTodayStats(enabled = true) {
  return useQuery({
    queryKey: ['daily_stats', todayId()],
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'daily_stats', todayId()));
      return snap.exists() ? (snap.data() as DailyStats) : EMPTY_STATS;
    },
    enabled,
    refetchInterval: 30_000,
  });
}

// Only ever called when the caller has already checked isOwner — the
// Firestore rules also enforce this, but the client should never even issue
// the read for a non-owner (see `enabled` in the calling component).
export function useTodayFinancials(enabled: boolean) {
  return useQuery({
    queryKey: ['daily_stats_financials', todayId()],
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'daily_stats_financials', todayId()));
      return snap.exists() ? (snap.data() as DailyStatsFinancials) : EMPTY_FINANCIALS;
    },
    enabled,
    refetchInterval: 30_000,
  });
}

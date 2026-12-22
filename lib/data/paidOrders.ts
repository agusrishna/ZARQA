'use client';

import { useQuery } from '@tanstack/react-query';
import { ExportTooLargeError, fetchPaidOrdersForExport } from '@/lib/data/finance';
import type { FinancePeriod } from '@/lib/seller/financePeriod';

// Reports read the period's orders once and add them up here. Firestore sums
// would need one composite index per amount and skip orders missing a field.
export const MAX_REPORT_ORDERS = 3000;

export function usePaidOrdersInPeriod(period: FinancePeriod, enabled: boolean) {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['paid-orders', period.from, period.to],
    queryFn: () => fetchPaidOrdersForExport(period, MAX_REPORT_ORDERS),
    enabled,
    staleTime: 60_000,
    retry: (count, cause) => !(cause instanceof ExportTooLargeError) && count < 1,
  });
  const message = !error ? '' : error instanceof ExportTooLargeError
    ? `Periode ini berisi lebih dari ${MAX_REPORT_ORDERS.toLocaleString('id-ID')} pesanan. Pilih periode yang lebih pendek.`
    : 'Data pesanan belum dapat dimuat.';
  return { orders: data, error: message, isLoading, refetch };
}

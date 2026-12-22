'use client';

import { useQuery } from '@tanstack/react-query';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { periodDayList, type FinancePeriod } from '@/lib/seller/financePeriod';
import { sumVitals } from '@/lib/seller/vitals';
import { sumTraffic, topProducts, trafficDay } from '@/lib/seller/traffic';

const PRODUCTS_PER_DAY = 20;
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

// Visits, funnel steps and paid-order totals per date. Functions store these
// under the UTC date, so a day here runs 07.00–07.00 WIB.
export function useShopTraffic(period: FinancePeriod, enabled: boolean) {
  return useQuery({
    queryKey: ['shop-traffic', period.from, period.to],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const days = await Promise.all(periodDayList(period).map(async (date) => {
        const traffic = doc(db, 'zarqa_traffic_daily', date);
        const [day, stats, rows] = await Promise.all([
          getDoc(traffic), getDoc(doc(db, 'daily_stats', date)),
          getDocs(query(collection(traffic, 'products'), orderBy('views', 'desc'), limit(PRODUCTS_PER_DAY))),
        ]);
        const paid = stats.data();
        return {
          ...trafficDay(date, day.data(), count(paid?.orders_count)), sales: count(paid?.gmv), units: count(paid?.items_sold),
          vitals: day.data()?.vitals as unknown,
          products: rows.docs.map((r) => ({ productId: r.id, views: count(r.data().views), cart_adds: count(r.data().cart_adds) })),
        };
      }));
      return { days, total: sumTraffic(days), vitals: sumVitals(days.map((d) => d.vitals)), products: topProducts(days.flatMap((d) => d.products), 200) };
    },
  });
}
export type ShopTraffic = NonNullable<ReturnType<typeof useShopTraffic>['data']>;

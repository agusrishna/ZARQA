import { toEpochSeconds } from '@/lib/firestoreTime';
import { jakartaDate, periodDayList, type FinancePeriod } from '@/lib/seller/financePeriod';
import type { Order } from '@/lib/types/order';

export const PERFORMANCE_PERIODS = [
  { id: 'today', label: 'Hari ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: '7d', label: '7 hari' },
  { id: '30d', label: '30 hari' },
  { id: 'day', label: 'Per hari' },
] as const;
export type PerformancePeriodId = (typeof PERFORMANCE_PERIODS)[number]['id'];

const DAY_MS = 86_400_000;
export const shiftDay = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export function performancePeriod(id: PerformancePeriodId, day: string, now: Date): FinancePeriod {
  const today = jakartaDate(now);
  if (id === 'yesterday') return { from: shiftDay(today, -1), to: shiftDay(today, -1) };
  if (id === '7d') return { from: shiftDay(today, -6), to: today };
  if (id === '30d') return { from: shiftDay(today, -29), to: today };
  if (id === 'day' && day && day <= today) return { from: day, to: day };
  return { from: today, to: today };
}

// The equally long period right before this one, for the comparison.
export function previousPeriod(period: FinancePeriod): FinancePeriod {
  const length = periodDayList(period).length;
  return { from: shiftDay(period.from, -length), to: shiftDay(period.from, -1) };
}

export interface SalesFigures { sales: number; orders: number; units: number; buyers: number; perOrder: number; perBuyer: number }
type PaidOrder = Pick<Order, 'userId' | 'items' | 'financials' | 'payment'>;

export function salesFigures(orders: PaidOrder[]): SalesFigures {
  const sales = orders.reduce((sum, o) => sum + o.financials.total, 0);
  const units = orders.reduce((sum, o) => sum + o.items.reduce((n, item) => n + item.quantity, 0), 0);
  const buyers = new Set(orders.map((o) => o.userId)).size;
  return {
    sales, orders: orders.length, units, buyers,
    perOrder: orders.length ? Math.round(sales / orders.length) : 0,
    perBuyer: buyers ? Math.round(sales / buyers) : 0,
  };
}

export interface SalesPoint { label: string; figures: SalesFigures }

// Hours for a single day (stopping at the current hour today), days otherwise. All WIB.
export function salesSeries(orders: PaidOrder[], period: FinancePeriod, now: Date): SalesPoint[] {
  const local = (o: PaidOrder) => new Date(((toEpochSeconds(o.payment.paid_at) ?? 0) + 7 * 3600) * 1000);
  const groups = new Map<string, PaidOrder[]>();
  const hourly = period.from === period.to;
  for (const order of orders) {
    const at = local(order);
    const key = hourly ? String(at.getUTCHours()) : at.toISOString().slice(0, 10);
    groups.set(key, [...(groups.get(key) ?? []), order]);
  }
  if (!hourly) return periodDayList(period).map((day) => ({ label: shortDay(day), figures: salesFigures(groups.get(day) ?? []) }));
  const last = period.from === jakartaDate(now) ? new Date(now.getTime() + 7 * 3600_000).getUTCHours() : 23;
  return Array.from({ length: last + 1 }, (_, hour) => ({
    label: `${String(hour).padStart(2, '0')}.00`, figures: salesFigures(groups.get(String(hour)) ?? []),
  }));
}

export function shortDay(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

// Percentage change with one decimal; null when there is nothing to compare with.
export function change(current: number, previous: number | undefined): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export interface ProductSales { productId: string; name: string; image: string; units: number; sales: number; orders: number }

export function productSales(orders: Pick<Order, 'items'>[]): ProductSales[] {
  const rows = new Map<string, ProductSales>();
  for (const order of orders) {
    const seen = new Set<string>();
    for (const item of order.items) {
      const row = rows.get(item.productId) ?? { productId: item.productId, name: item.name, image: item.image, units: 0, sales: 0, orders: 0 };
      row.units += item.quantity;
      row.sales += item.quantity * item.price_at_purchase;
      if (!seen.has(item.productId)) row.orders += 1;
      seen.add(item.productId);
      rows.set(item.productId, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name, 'id'));
}

// Round axis top: 1, 2, 2.5, 5 or 10 times a power of ten.
export function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 2.5, 5, 10].find((step) => step * power >= value) ?? 10) * power;
}

export function shopRating(products: Array<{ ratingAvg?: number; ratingCount?: number }>) {
  const count = products.reduce((sum, p) => sum + (p.ratingCount ?? 0), 0);
  if (!count) return null;
  const total = products.reduce((sum, p) => sum + (p.ratingAvg ?? 0) * (p.ratingCount ?? 0), 0);
  return { average: Math.round((total / count) * 10) / 10, count };
}

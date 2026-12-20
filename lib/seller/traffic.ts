// Pure helpers for the seller traffic report (zarqa_traffic_daily).
export const CHANNEL_LABELS: Record<string, string> = {
  direct: 'Langsung', search: 'Mesin pencari', social: 'Media sosial', marketplace: 'Marketplace', campaign: 'Kampanye (utm)', other: 'Situs lain',
};

export interface TrafficDay {
  date: string;
  sessions: number;
  product_views: number;
  cart_adds: number;
  checkouts: number;
  orders: number;
  sources: Record<string, number>;
}

export function trafficDay(date: string, data: Record<string, unknown> | undefined, orders: number): TrafficDay {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const rawSources = (data?.sources ?? {}) as Record<string, unknown>;
  const sources = Object.fromEntries(Object.entries(rawSources).map(([k, v]) => [k, n(v)]).filter(([, v]) => (v as number) > 0));
  return { date, sessions: n(data?.sessions), product_views: n(data?.product_views), cart_adds: n(data?.cart_adds), checkouts: n(data?.checkouts), orders: n(orders), sources };
}

export function sumTraffic(days: TrafficDay[]) {
  const total = { sessions: 0, product_views: 0, cart_adds: 0, checkouts: 0, orders: 0, sources: {} as Record<string, number> };
  for (const d of days) {
    total.sessions += d.sessions; total.product_views += d.product_views; total.cart_adds += d.cart_adds;
    total.checkouts += d.checkouts; total.orders += d.orders;
    for (const [k, v] of Object.entries(d.sources)) total.sources[k] = (total.sources[k] ?? 0) + v;
  }
  return total;
}

// Share as a percentage with one decimal, or null when there is nothing to divide by.
export function rate(part: number, whole: number) {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export function formatRate(value: number | null) {
  return value === null ? '–' : `${value.toLocaleString('id-ID')}%`;
}

export interface ProductTraffic { productId: string; views: number; cart_adds: number }

// Adds up per-day product rows and keeps the most viewed.
export function topProducts(rows: ProductTraffic[], count = 10) {
  const merged = new Map<string, ProductTraffic>();
  for (const row of rows) {
    const current = merged.get(row.productId) ?? { productId: row.productId, views: 0, cart_adds: 0 };
    current.views += row.views; current.cart_adds += row.cart_adds;
    merged.set(row.productId, current);
  }
  return [...merged.values()].sort((a, b) => b.views - a.views || b.cart_adds - a.cart_adds || a.productId.localeCompare(b.productId)).slice(0, count);
}

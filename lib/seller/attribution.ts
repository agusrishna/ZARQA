// Pure helpers for the owner's attribution report (zarqa_attribution_daily).
export const ATTRIBUTION_CHANNELS: Record<string, string> = {
  direct: 'Langsung / tanpa sumber', search: 'Mesin pencari', social: 'Media sosial', marketplace: 'Marketplace', campaign: 'Kampanye (utm)', other: 'Situs lain',
};

export interface AttributionRow { key: string; orders: number; revenue: number }

type Cells = Record<string, { orders?: unknown; revenue?: unknown }>;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

// Adds one map (channels, campaigns or vouchers) across days, largest revenue first.
export function mergeCells(days: Array<Record<string, unknown> | undefined>, field: 'channels' | 'campaigns' | 'vouchers'): AttributionRow[] {
  const totals = new Map<string, AttributionRow>();
  for (const day of days) {
    const cells = (day?.[field] ?? {}) as Cells;
    for (const [key, cell] of Object.entries(cells)) {
      const row = totals.get(key) ?? { key, orders: 0, revenue: 0 };
      row.orders += num(cell?.orders);
      row.revenue += num(cell?.revenue);
      totals.set(key, row);
    }
  }
  return [...totals.values()].filter((r) => r.orders > 0).sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || a.key.localeCompare(b.key));
}

export function totalsOf(days: Array<Record<string, unknown> | undefined>) {
  return days.reduce<{ orders: number; revenue: number }>((t, d) => ({ orders: t.orders + num(d?.orders), revenue: t.revenue + num(d?.revenue) }), { orders: 0, revenue: 0 });
}

export function lastUtcDates(count: number, now: number) {
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Array.from({ length: count }, (_, i) => new Date(midnight - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

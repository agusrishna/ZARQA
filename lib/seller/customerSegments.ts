// Simple buyer segments for staff, from the per-buyer summary.
export const NEW_DAYS = 30;
export const LOYAL_ORDERS = 3;
export const DORMANT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Segment = 'new' | 'loyal' | 'dormant' | 'regular';
export const SEGMENTS: Segment[] = ['new', 'loyal', 'dormant', 'regular'];

export const SEGMENT_LABEL: Record<Segment, string> = {
  new: 'Baru',
  loyal: 'Langganan',
  dormant: 'Lama tidak belanja',
  regular: 'Reguler',
};

export const SEGMENT_HELP: Record<Segment, string> = {
  new: `Belanja pertama dalam ${NEW_DAYS} hari terakhir`,
  loyal: `${LOYAL_ORDERS} pesanan dibayar atau lebih`,
  dormant: `Tidak ada pembayaran ${DORMANT_DAYS} hari terakhir`,
  regular: 'Selain itu',
};

export interface CustomerFacts {
  paidOrders: number;
  firstPaidMs?: number;
  lastPaidMs?: number;
}

// One segment per buyer; dormant wins, so a lapsed regular is easy to find.
export function segmentOf(c: CustomerFacts, nowMs: number): Segment {
  if (c.lastPaidMs !== undefined && nowMs - c.lastPaidMs >= DORMANT_DAYS * DAY_MS) return 'dormant';
  if (c.paidOrders >= LOYAL_ORDERS) return 'loyal';
  if (c.firstPaidMs !== undefined && nowMs - c.firstPaidMs < NEW_DAYS * DAY_MS) return 'new';
  return 'regular';
}

export function parseSegment(value: string | null): Segment | null {
  return value && (SEGMENTS as string[]).includes(value) ? (value as Segment) : null;
}

// Range bounds for listing a segment with one indexed field.
export function segmentCutoff(segment: Segment, nowMs: number) {
  if (segment === 'new') return { field: 'firstPaidAt' as const, op: '>' as const, ms: nowMs - NEW_DAYS * DAY_MS };
  if (segment === 'dormant') return { field: 'lastPaidAt' as const, op: '<=' as const, ms: nowMs - DORMANT_DAYS * DAY_MS };
  return null;
}

export function averageOrder(totalSpent: number, paidOrders: number) {
  return paidOrders > 0 ? Math.round(totalSpent / paidOrders) : 0;
}

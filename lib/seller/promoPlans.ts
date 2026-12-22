import { formatRupiah } from '@/lib/format';

/** Routine promotions planned by the AI. functions/services/promo_planner.py makes and applies them. */
export type PromoRound = 'daily' | 'weekly' | 'monthly';
export interface PromoAiSettings {
  daily: boolean; weekly: boolean; monthly: boolean; auto: boolean;
  maxPercent: number; minMargin: number; maxProducts: number; flashHour: number; flashHours: number; flashQuota: number;
}
export interface PlanItem { productId: string; name: string; image: string; percent: number; why: string; prices: Record<string, number>; regular: Record<string, number>; units?: number }
export interface PromoPlan {
  id: string; kind: PromoRound; occasion: string; name: string; reason: string; source: 'ai' | 'rule';
  status: 'draft' | 'live' | 'dismissed' | 'skipped'; startsAtMs: number; endsAtMs: number; items: PlanItem[]; measured?: boolean;
}

export const DEFAULT_PROMO_AI: PromoAiSettings = {
  daily: false, weekly: false, monthly: false, auto: false, maxPercent: 20, minMargin: 15, maxProducts: 5, flashHour: 18, flashHours: 6, flashQuota: 5,
};
export const PROMO_AI_LIMITS = {
  maxPercent: [5, 50], minMargin: [0, 100], maxProducts: [1, 10], flashHour: [0, 23], flashHours: [1, 24], flashQuota: [1, 100],
} as const satisfies Partial<Record<keyof PromoAiSettings, readonly [number, number]>>;
export type PromoAiNumber = keyof typeof PROMO_AI_LIMITS;

export const ROUNDS: Array<{ id: PromoRound; title: string; detail: string }> = [
  { id: 'daily', title: 'Harian', detail: 'Flash sale dengan jam dan kuota terbatas' },
  { id: 'weekly', title: 'Mingguan', detail: 'Diskon toko Senin sampai Minggu, produknya bergantian' },
  { id: 'monthly', title: 'Bulanan', detail: 'Tanggal kembar (1.1, 2.2, …) dan gajian tanggal 25 sampai 27' },
];

export function parsePromoAi(data: Record<string, unknown> | undefined): PromoAiSettings {
  const result = { ...DEFAULT_PROMO_AI };
  for (const key of ['daily', 'weekly', 'monthly', 'auto'] as const) result[key] = data?.[key] === true;
  for (const [key, [low, high]] of Object.entries(PROMO_AI_LIMITS) as Array<[PromoAiNumber, readonly [number, number]]>) {
    const value = data?.[key];
    if (Number.isInteger(value) && (value as number) >= low && (value as number) <= high) result[key] = value as number;
  }
  return result;
}

const NUMBER_LABEL: Record<PromoAiNumber, string> = {
  maxPercent: 'Diskon paling besar', minMargin: 'Untung paling kecil', maxProducts: 'Jumlah produk', flashHour: 'Jam mulai', flashHours: 'Lama flash sale', flashQuota: 'Kuota per varian',
};

export function checkPromoAi(settings: PromoAiSettings): string | null {
  for (const [key, [low, high]] of Object.entries(PROMO_AI_LIMITS) as Array<[PromoAiNumber, readonly [number, number]]>) {
    if (!Number.isInteger(settings[key]) || settings[key] < low || settings[key] > high) return `${NUMBER_LABEL[key]} harus ${low} sampai ${high}.`;
  }
  return null;
}

export type PlanState = 'draft' | 'scheduled' | 'live' | 'ended' | 'expired' | 'dismissed' | 'skipped';
export const PLAN_STATE_LABEL: Record<PlanState, string> = {
  draft: 'Perlu disetujui', scheduled: 'Terjadwal', live: 'Berlangsung', ended: 'Selesai', expired: 'Lewat', dismissed: 'Ditolak', skipped: 'Tidak dibuat',
};

export function planState(plan: PromoPlan, nowMs: number): PlanState {
  if (plan.status === 'dismissed' || plan.status === 'skipped') return plan.status;
  if (plan.status === 'draft') return nowMs >= plan.endsAtMs ? 'expired' : 'draft';
  return nowMs < plan.startsAtMs ? 'scheduled' : nowMs < plan.endsAtMs ? 'live' : 'ended';
}

const range = (values: number[]) => {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return low === high ? formatRupiah(low) : `${formatRupiah(low)} sampai ${formatRupiah(high)}`;
};
export const planPrices = (item: PlanItem) => ({ now: range(Object.values(item.prices)), before: range(Object.values(item.regular).length ? Object.keys(item.prices).map((sku) => item.regular[sku]) : [0]) });

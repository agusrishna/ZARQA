// Mirrors functions/services/loyalty.py. The server re-checks every number.
export interface LoyaltySettings { enabled: boolean; earnPer: number; pointValue: number; maxRedeemPercent: number; expiryMonths: number }

export const LOYALTY_DEFAULTS: LoyaltySettings = { enabled: false, earnPer: 1000, pointValue: 1, maxRedeemPercent: 50, expiryMonths: 12 };
export const LOYALTY_LIMITS = { earnPer: [100, 1_000_000], pointValue: [1, 10_000], maxRedeemPercent: [1, 100], expiryMonths: [1, 60] } as const;

type Numeric = keyof typeof LOYALTY_LIMITS;

export function cleanLoyaltySettings(data: Record<string, unknown> | undefined): LoyaltySettings {
  const out = { ...LOYALTY_DEFAULTS };
  if (typeof data?.enabled === 'boolean') out.enabled = data.enabled;
  for (const key of Object.keys(LOYALTY_LIMITS) as Numeric[]) {
    const value = data?.[key];
    const [low, high] = LOYALTY_LIMITS[key];
    if (Number.isSafeInteger(value) && (value as number) >= low && (value as number) <= high) out[key] = value as number;
  }
  return out;
}

export function validateLoyaltySettings(s: LoyaltySettings): string | null {
  for (const key of Object.keys(LOYALTY_LIMITS) as Numeric[]) {
    const [low, high] = LOYALTY_LIMITS[key];
    if (!Number.isSafeInteger(s[key]) || s[key] < low || s[key] > high) return `Nilai ${key} harus bilangan bulat ${low}–${high}.`;
  }
  return null;
}

export function redeemLimit(balance: number, goods: number, s: LoyaltySettings) {
  if (!s.enabled || balance <= 0 || goods <= 0) return 0;
  return Math.min(balance, Math.floor(Math.floor((goods * s.maxRedeemPercent) / 100) / s.pointValue));
}

export function earnedPoints(goodsPaid: number, s: LoyaltySettings) {
  return s.enabled ? Math.floor(Math.max(0, goodsPaid) / s.earnPer) : 0;
}

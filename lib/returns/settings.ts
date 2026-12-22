// Mirrors functions/services/return_settings.py. The server applies the rules.
export interface ReturnSettings { days: number; autoApproveDays: number; autoRefund: boolean }

export const RETURN_DEFAULTS: ReturnSettings = { days: 7, autoApproveDays: 2, autoRefund: true };
export const RETURN_LIMITS = { days: [1, 30], autoApproveDays: [0, 14] } as const;
type Numeric = keyof typeof RETURN_LIMITS;

const fits = (key: Numeric, value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= RETURN_LIMITS[key][0] && (value as number) <= RETURN_LIMITS[key][1];

export function cleanReturnSettings(data: Record<string, unknown> | undefined): ReturnSettings {
  const out = { ...RETURN_DEFAULTS };
  if (typeof data?.autoRefund === 'boolean') out.autoRefund = data.autoRefund;
  for (const key of Object.keys(RETURN_LIMITS) as Numeric[]) if (fits(key, data?.[key])) out[key] = data![key] as number;
  return out;
}

export const validReturnSettings = (s: ReturnSettings) => (Object.keys(RETURN_LIMITS) as Numeric[]).every((key) => fits(key, s[key]));

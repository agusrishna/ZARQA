// Page speed of real visits (Core Web Vitals), counted per range by track_visit.
// Keep the limits in step with VITAL_LIMITS in functions/services/visit_analytics.py.
export type VitalName = 'LCP' | 'INP' | 'CLS';
export type Device = 'mobile' | 'desktop';

export const VITALS: Record<VitalName, { label: string; good: number; limits: readonly number[] }> = {
  LCP: { label: 'Isi utama muncul', good: 2500, limits: [1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000] },
  INP: { label: 'Respons sentuhan', good: 200, limits: [50, 100, 150, 200, 300, 500, 1000] },
  CLS: { label: 'Pergeseran tampilan', good: 0.1, limits: [0.01, 0.05, 0.1, 0.15, 0.25, 0.5] },
};
export const VITAL_NAMES = Object.keys(VITALS) as VitalName[];
export const DEVICES: Array<{ id: Device; label: string }> = [{ id: 'mobile', label: 'HP' }, { id: 'desktop', label: 'Desktop' }];

export type VitalTotals = Record<Device, Record<VitalName, number[]>>;

const record = (value: unknown) => (value && typeof value === 'object' ? value as Record<string, unknown> : {});

export function sumVitals(days: unknown[]): VitalTotals {
  const total = (device: Device) => Object.fromEntries(VITAL_NAMES.map((name) => [name,
    Array.from({ length: VITALS[name].limits.length + 1 }, (_, i) => days.reduce<number>((sum, day) => {
      const n = record(record(record(day)[device])[name])[`b${i}`];
      return sum + (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);
    }, 0)),
  ])) as Record<VitalName, number[]>;
  return { mobile: total('mobile'), desktop: total('desktop') };
}

// Only ranges are stored, so this is the upper limit of the range holding the
// 75th percentile; a null limit means it is above the last one.
export function p75(totals: VitalTotals, device: Device, name: VitalName) {
  const counts = totals[device][name];
  const samples = counts.reduce((sum, n) => sum + n, 0);
  if (!samples) return null;
  let seen = 0;
  const index = counts.findIndex((n) => (seen += n) >= samples * 0.75);
  const limit = VITALS[name].limits[index] ?? null;
  return { samples, limit, good: limit !== null && limit <= VITALS[name].good };
}

export function vitalText(name: VitalName, limit: number | null) {
  const value = limit ?? VITALS[name].limits[VITALS[name].limits.length - 1];
  const text = name === 'LCP' ? `${(value / 1000).toLocaleString('id-ID')} dtk` : name === 'INP' ? `${value.toLocaleString('id-ID')} md` : value.toLocaleString('id-ID');
  return `${limit === null ? '>' : '≤'} ${text}`;
}

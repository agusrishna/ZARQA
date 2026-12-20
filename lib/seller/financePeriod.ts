// Finance periods in Jakarta time (UTC+7, no daylight saving).
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_PERIOD_DAYS = 92;
// Daily rows are shown up to this length; longer periods show totals only.
export const MAX_DAILY_ROWS = 31;

export interface FinancePeriod {
  from: string; // YYYY-MM-DD, Jakarta, inclusive
  to: string; // YYYY-MM-DD, Jakarta, inclusive
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function jakartaDate(instant: Date) {
  return new Date(instant.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 10);
}

// The UTC instant at which a Jakarta calendar day starts.
export function jakartaDayStart(day: string) {
  return new Date(Date.parse(`${day}T00:00:00Z`) - JAKARTA_OFFSET_MS);
}

function addDays(day: string, days: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function periodDays(period: FinancePeriod) {
  return Math.round((Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / DAY_MS) + 1;
}

// [start, end) as UTC instants for a Firestore range query.
export function periodBounds(period: FinancePeriod) {
  return { start: jakartaDayStart(period.from), end: jakartaDayStart(addDays(period.to, 1)) };
}

export function periodDayList(period: FinancePeriod) {
  return Array.from({ length: periodDays(period) }, (_, index) => addDays(period.from, index));
}

export const PERIOD_PRESETS = [
  { id: 'today', label: 'Hari ini' },
  { id: '7d', label: '7 hari terakhir' },
  { id: 'month', label: 'Bulan ini' },
  { id: 'last_month', label: 'Bulan lalu' },
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]['id'];

export function presetPeriod(preset: PeriodPreset, now: Date): FinancePeriod {
  const today = jakartaDate(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (preset) {
    case 'today': return { from: today, to: today };
    case '7d': return { from: addDays(today, -6), to: today };
    case 'month': return { from: monthStart, to: today };
    case 'last_month': {
      const lastDay = addDays(monthStart, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
  }
}

// Reads ?from=&to= and rejects anything that is not a sane past-or-today range.
export function parsePeriod(params: { get(name: string): string | null }, now: Date): FinancePeriod | null {
  const from = params.get('from');
  const to = params.get('to');
  if (!from || !to || !DATE.test(from) || !DATE.test(to)) return null;
  if (Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) return null;
  // Reject impossible dates such as 2026-02-31, which Date.parse rolls over.
  if (addDays(from, 0) !== from || addDays(to, 0) !== to) return null;
  const period = { from, to };
  const days = periodDays(period);
  if (days < 1 || days > MAX_PERIOD_DAYS || to > jakartaDate(now)) return null;
  return period;
}

export function formatPeriod(period: FinancePeriod) {
  const format = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return period.from === period.to ? format(period.from) : `${format(period.from)} – ${format(period.to)}`;
}

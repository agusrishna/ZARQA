/** Courier providers send delivery times in English ("1 - 2 days"); buyers read Indonesian. */
export function durationText(duration: string): string {
  return duration
    .replace(/(\d+)\s*-\s*\1(?!\d)/, '$1')
    .replace(/\bdays?\b/gi, 'hari')
    .replace(/\bhours?\b/gi, 'jam')
    .replace(/\bminutes?\b/gi, 'menit');
}

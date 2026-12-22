/** How many questions staff answered within 12 hours. Automatic replies do not count. */
export const ANSWER_WINDOW_MS = 12 * 3600_000;
export const RATE_DAYS = 30;

export interface ChatDay { asked?: number; answered?: number; seconds?: number }

/** overdue: questions still waiting after the 12 hours; they have no day record yet. */
export function answerRate(days: ChatDay[], overdue: number): { percent: number | null; averageSeconds: number | null } {
  const sum = (key: keyof ChatDay) => days.reduce((total, day) => total + (Number(day[key]) || 0), 0);
  const asked = sum('asked') + overdue;
  const answered = sum('answered');
  return { percent: asked ? Math.round((answered / asked) * 100) : null, averageSeconds: answered ? Math.round(sum('seconds') / answered) : null };
}

export function durationLabel(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} menit`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} jam${rest ? ` ${rest} menit` : ''}`;
}

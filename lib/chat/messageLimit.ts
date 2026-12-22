// Buyers may send at most BUYER_MESSAGES_PER_HOUR messages to the shop in a
// rolling window that starts with the first message after the last window ended.
// Firestore rules enforce the same numbers; this mirrors them for the UI.
export const BUYER_MESSAGES_PER_HOUR = 30;
export const LIMIT_WINDOW_MS = 60 * 60 * 1000;

export interface LimitState {
  windowStartMs: number;
  count: number;
}

export type LimitDecision =
  | { allowed: true; reset: boolean; count: number }
  | { allowed: false; retryAtMs: number };

export function decideBuyerMessage(current: LimitState | null, nowMs: number): LimitDecision {
  if (!current || nowMs - current.windowStartMs >= LIMIT_WINDOW_MS) return { allowed: true, reset: true, count: 1 };
  if (current.count >= BUYER_MESSAGES_PER_HOUR) return { allowed: false, retryAtMs: current.windowStartMs + LIMIT_WINDOW_MS };
  return { allowed: true, reset: false, count: current.count + 1 };
}

export function remainingMessages(current: LimitState | null, nowMs: number) {
  if (!current || nowMs - current.windowStartMs >= LIMIT_WINDOW_MS) return BUYER_MESSAGES_PER_HOUR;
  return Math.max(0, BUYER_MESSAGES_PER_HOUR - current.count);
}

export function formatRetry(retryAtMs: number) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
    .format(new Date(retryAtMs)) + ' WIB';
}

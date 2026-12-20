import type { Timestamp } from 'firebase/firestore';

// Cloud Functions write server timestamps, which the web SDK reads as
// Timestamp objects. Older fixtures and tests may hold epoch seconds.
export type FirestoreTime = Timestamp | number;

export function toEpochSeconds(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined;
  if (value && typeof value === 'object' && 'seconds' in value) {
    const seconds = (value as { seconds: unknown }).seconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0) return seconds;
  }
  return undefined;
}

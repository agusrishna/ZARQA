'use client';

import { httpsCallable } from 'firebase/functions';
import { functions } from '@/lib/firebase/client';
import { functionName } from '@/lib/functions/name';

import { eventKey, sessionSource, visitSession, type VisitEvent } from './visitCore';

export type { VisitEvent };
const SOURCE_KEY = 'zarqa_visit_source';
const FLUSH_MS = 1500;
const MAX_BATCH = 20;

const queue: VisitEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const sent = new Set<string>();

const trackFn = httpsCallable<Record<string, unknown>, { counted: number }>(functions, functionName('track_visit'));

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!queue.length) return;
  const events = queue.splice(0, MAX_BATCH);
  let source: { referrer: string; utmSource: string } = { referrer: '', utmSource: '' };
  try {
    const saved = sessionStorage.getItem(SOURCE_KEY);
    if (saved) source = JSON.parse(saved);
  } catch { /* the source is optional */ }
  // Analytics must never get in the buyer's way: failures are dropped.
  trackFn({ session: visitSession(), events, ...source }).catch(() => {});
  if (queue.length) timer = setTimeout(flush, FLUSH_MS);
}

export function trackVisit(event: VisitEvent) {
  if (typeof window === 'undefined' || process.env.NEXT_PUBLIC_ZARQA_DISABLE_ANALYTICS === 'true') return;
  const key = eventKey(event);
  if (sent.has(key)) return;
  sent.add(key);
  try {
    if (!sessionStorage.getItem(SOURCE_KEY)) {
      sessionStorage.setItem(SOURCE_KEY, JSON.stringify(sessionSource(document.referrer, location.search, location.hostname)));
    }
  } catch { /* private mode: no source */ }
  queue.push(event);
  // Speed samples arrive as the page is hidden, when timers may never run.
  if (document.visibilityState === 'hidden') {
    if (timer) clearTimeout(timer);
    timer = null;
    queueMicrotask(flush);
  } else if (!timer) timer = setTimeout(flush, FLUSH_MS);
}

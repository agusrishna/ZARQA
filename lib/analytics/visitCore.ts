// Anonymous funnel events; the server counts each step once per session a day.
export type VisitEvent =
  | { type: 'visit' }
  | { type: 'product_view'; productId: string }
  | { type: 'add_to_cart'; productId: string }
  | { type: 'begin_checkout' }
  | { type: 'vital'; name: VitalName; value: number; device: 'mobile' | 'desktop' };

export type VitalName = 'LCP' | 'INP' | 'CLS';
const VITAL_NAMES: readonly string[] = ['LCP', 'INP', 'CLS'];

// A page speed sample from the browser, or null for metrics the shop does not keep.
export function vitalEvent(metric: { name: string; value: number }, viewport: number): VisitEvent | null {
  if (!VITAL_NAMES.includes(metric.name) || !Number.isFinite(metric.value) || metric.value < 0) return null;
  return {
    type: 'vital', name: metric.name as VitalName, device: viewport < 768 ? 'mobile' : 'desktop',
    value: metric.name === 'CLS' ? Math.round(metric.value * 1000) / 1000 : Math.round(metric.value),
  };
}

const SESSION_KEY = 'zarqa_visit_session';

function randomId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// One id per browser tab session; cleared when the tab closes.
export function visitSession(storage: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage) {
  let id = storage.getItem(SESSION_KEY);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    id = randomId();
    storage.setItem(SESSION_KEY, id);
  }
  return id;
}

// Only the referring host and utm_source, read on the session's first page.
export function sessionSource(referrer: string, search: string, ownHost: string) {
  let host = '';
  try { host = referrer ? new URL(referrer).hostname : ''; } catch { host = ''; }
  const utmSource = new URLSearchParams(search).get('utm_source')?.slice(0, 60) ?? '';
  return { referrer: host === ownHost ? '' : host, utmSource };
}

export function eventKey(event: VisitEvent) {
  if (event.type === 'vital') return `vital:${event.name}`;
  return 'productId' in event ? `${event.type}:${event.productId}` : event.type;
}

// Last non-direct touch, kept 30 days in localStorage and sent with checkout.
// Mirrors functions/services/attribution.py; the server re-checks everything.
export interface Touch {
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  at: number;
}

export const TOUCH_KEY = 'zarqa_last_touch';
export const TOUCH_MAX_AGE_MS = 30 * 86_400_000;

// A touch from this landing, or null for direct visits and internal navigation.
export function touchFrom(referrer: string, search: string, ownHost: string, now: number): Touch | null {
  const params = new URLSearchParams(search);
  const pick = (name: string, limit: number) => (params.get(name) ?? '').trim().slice(0, limit);
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  if (host === ownHost.toLowerCase()) host = '';
  const touch = { referrer: host, utmSource: pick('utm_source', 60), utmMedium: pick('utm_medium', 60), utmCampaign: pick('utm_campaign', 80), at: now };
  return touch.referrer || touch.utmSource ? touch : null;
}

export function storedTouch(raw: string | null, now: number): Touch | null {
  if (!raw) return null;
  try {
    const touch = JSON.parse(raw) as Touch;
    if (typeof touch.at !== 'number' || now - touch.at > TOUCH_MAX_AGE_MS || now < touch.at - 60_000) return null;
    return {
      referrer: String(touch.referrer ?? '').slice(0, 253), utmSource: String(touch.utmSource ?? '').slice(0, 60),
      utmMedium: String(touch.utmMedium ?? '').slice(0, 60), utmCampaign: String(touch.utmCampaign ?? '').slice(0, 80), at: touch.at,
    };
  } catch {
    return null;
  }
}

export function captureTouch() {
  try {
    const touch = touchFrom(document.referrer, location.search, location.hostname, Date.now());
    if (touch) localStorage.setItem(TOUCH_KEY, JSON.stringify(touch));
  } catch { /* storage blocked: no attribution */ }
}

export function currentTouch(): Touch | null {
  try { return storedTouch(localStorage.getItem(TOUCH_KEY), Date.now()); } catch { return null; }
}

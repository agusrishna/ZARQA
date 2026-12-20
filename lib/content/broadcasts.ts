// Mirrors the zarqa_broadcasts rules and functions/services/broadcasts.py.
export const BROADCAST_LIMITS = { title: 80, body: 300, link: 120 } as const;
export const BROADCAST_GAP_MS = 24 * 3_600_000;
// An internal path only: never "//host", which browsers treat as another site.
export const LINK_PATTERN = /^\/([a-z0-9_?=&-][a-z0-9/_?=&-]*)?$/;

export interface BroadcastDraft { title: string; body: string; link: string }

export function validateBroadcast(d: BroadcastDraft): string | null {
  if (!d.title.trim() || d.title.trim().length > BROADCAST_LIMITS.title) return `Isi judul (maksimal ${BROADCAST_LIMITS.title} karakter).`;
  if (!d.body.trim() || d.body.trim().length > BROADCAST_LIMITS.body) return `Isi pesan (maksimal ${BROADCAST_LIMITS.body} karakter).`;
  if (d.link && (d.link.length > BROADCAST_LIMITS.link || !LINK_PATTERN.test(d.link))) return 'Tautan harus halaman ZARQA, misalnya /kategori atau /product/abc.';
  return null;
}

// When the next broadcast may go out, given the last sent time.
export function nextAllowedAt(lastSentAt: number | null) {
  return lastSentAt ? lastSentAt + BROADCAST_GAP_MS : 0;
}

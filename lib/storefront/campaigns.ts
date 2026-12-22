import { toEpochSeconds } from '@/lib/firestoreTime';

export const MAX_CAMPAIGN_DAYS = 90;
export const MAX_CAMPAIGNS_SHOWN = 50;
const WIB_OFFSET_SECONDS = 7 * 3600;

export interface HomeCampaign {
  id: string;
  title: string;
  body: string;
  cta: string;
  href: string;
  startsAt: number; // epoch seconds
  endsAt: number;
  image?: string;
  // Shown on the campaign's own page, /promo/{id}.
  story?: string;
  productIds?: string[];
}

export type CampaignInput = Omit<HomeCampaign, 'id'>;
export type CampaignStatus = 'scheduled' | 'live' | 'ended';

// Same-site links only: all categories, one category, or search with an optional query.
export const CAMPAIGN_HREF = /^\/(kategori(\/[a-z0-9-]{1,60})?|search(\?q=[a-z0-9+%-]{1,60})?)$/;

export const STORY_MAX = 2000;
export const MAX_CAMPAIGN_PRODUCTS = 12;
export const promoPath = (id: string) => `/promo/${id}`;

// Only hosts next/image may load; anything else would break the home page.
const IMAGE_URL = /^(https:\/\/(firebasestorage|storage)\.googleapis\.com|https:\/\/picsum\.photos|http:\/\/(127\.0\.0\.1|localhost):\d+)\/\S+$/;

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null;

export function parseCampaign(id: string, value: unknown): HomeCampaign | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const title = text(data.title, 80);
  const body = text(data.body, 180);
  const cta = text(data.cta, 36);
  const href = typeof data.href === 'string' && (CAMPAIGN_HREF.test(data.href) || data.href === promoPath(id)) ? data.href : null;
  const startsAt = toEpochSeconds(data.startsAt);
  const endsAt = toEpochSeconds(data.endsAt);
  if (!title || !body || !cta || !href || !startsAt || !endsAt || endsAt <= startsAt) return null;
  const image = typeof data.image === 'string' && IMAGE_URL.test(data.image) ? data.image : null;
  const story = text(data.story, STORY_MAX);
  const productIds = (Array.isArray(data.productIds) ? data.productIds : [])
    .filter((p): p is string => typeof p === 'string' && p !== '' && !p.includes('/')).slice(0, MAX_CAMPAIGN_PRODUCTS);
  return { id, title, body, cta, href, startsAt, endsAt, ...(image ? { image } : {}), ...(story ? { story } : {}), ...(productIds.length ? { productIds } : {}) };
}

export function campaignStatus(campaign: Pick<HomeCampaign, 'startsAt' | 'endsAt'>, now: number): CampaignStatus {
  if (now < campaign.startsAt) return 'scheduled';
  return now < campaign.endsAt ? 'live' : 'ended';
}

// When campaigns overlap, the one that started most recently wins.
export function activeCampaign(campaigns: HomeCampaign[], now: number) {
  return campaigns
    .filter((campaign) => campaignStatus(campaign, now) === 'live')
    .sort((a, b) => b.startsAt - a.startsAt || a.id.localeCompare(b.id))[0] ?? null;
}

// Live first, then scheduled by start, then ended by most recent end.
export function sortForManagement(campaigns: HomeCampaign[], now: number) {
  const rank = { live: 0, scheduled: 1, ended: 2 } as const;
  return [...campaigns].sort((a, b) => {
    const sa = campaignStatus(a, now);
    const sb = campaignStatus(b, now);
    if (sa !== sb) return rank[sa] - rank[sb];
    return sa === 'ended' ? b.endsAt - a.endsAt : a.startsAt - b.startsAt;
  });
}

export function validateCampaign(input: CampaignInput, now: number, id = ''): string | null {
  if (!input.title.trim() || input.title.length > 80) return 'Judul wajib diisi, maksimal 80 karakter.';
  if (!input.body.trim() || input.body.length > 180) return 'Deskripsi wajib diisi, maksimal 180 karakter.';
  if (!input.cta.trim() || input.cta.length > 36) return 'Teks tombol wajib diisi, maksimal 36 karakter.';
  if (!CAMPAIGN_HREF.test(input.href) && !(id && input.href === promoPath(id))) return 'Tujuan tombol harus halaman kategori atau pencarian di toko ini.';
  if ((input.story ?? '').length > STORY_MAX) return `Isi halaman promo maksimal ${STORY_MAX} karakter.`;
  if (id && input.href === promoPath(id) && !input.productIds?.length && !input.story?.trim()) return 'Isi halaman promo dengan tulisan atau produk.';
  if (!Number.isFinite(input.startsAt) || !Number.isFinite(input.endsAt)) return 'Isi waktu mulai dan selesai.';
  if (input.endsAt <= input.startsAt) return 'Waktu selesai harus setelah waktu mulai.';
  if (input.endsAt <= now) return 'Waktu selesai sudah lewat.';
  if (input.endsAt - input.startsAt > MAX_CAMPAIGN_DAYS * 86400) return `Kampanye paling lama ${MAX_CAMPAIGN_DAYS} hari.`;
  return null;
}

// <input type="datetime-local"> values are read and shown in WIB, whatever the browser's zone.
export function fromWibInput(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return Number.NaN;
  const [, y, mo, d, h, mi] = match.map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) / 1000 - WIB_OFFSET_SECONDS;
}

export function toWibInput(seconds: number): string {
  return new Date((seconds + WIB_OFFSET_SECONDS) * 1000).toISOString().slice(0, 16);
}

export function formatWib(seconds: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(seconds * 1000)) + ' WIB';
}

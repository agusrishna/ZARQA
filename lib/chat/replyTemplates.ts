import { normalize } from '@/lib/product/search';
import type { OrderStatus } from '@/lib/types/order';

export const TEMPLATE_TITLE_MAX = 40;
export const TEMPLATE_TEXT_MAX = 1000;
export const TEMPLATES_MAX = 30;
export const SUGGESTIONS_SHOWN = 3;
// Learned words per template are capped so a template document stays small.
export const LEARNED_WORDS_MAX = 300;
export const WORDS_PER_MESSAGE = 8;

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: 'Menunggu pembayaran',
  paid: 'Dibayar',
  processing: 'Diproses',
  shipped: 'Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

export const PLACEHOLDERS = ['{pesanan}', '{status}', '{resi}', '{kurir}'] as const;

export interface ReplyTemplate {
  id: string;
  title: string;
  text: string;
  // What staff habits taught this template: how often it was sent, after which
  // buyer words, and in which order status.
  uses: number;
  words: Record<string, number>;
  statuses: Record<string, number>;
}

export interface ReplyContext {
  orderId: string;
  // Absent in a chat that is not about an order.
  status?: OrderStatus;
  waybill?: string;
  courier?: string;
  buyerText: string; // the buyer's latest message, empty when staff writes first
}

export interface Suggestion {
  template: ReplyTemplate;
  score: number;
  reason: string;
}

// Greetings and fillers carry no meaning for picking a reply.
const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'ini', 'itu', 'ada', 'apa', 'apakah', 'saya', 'aku', 'kami',
  'kak', 'ka', 'kakak', 'min', 'admin', 'gan', 'sis', 'bang', 'mas', 'mbak', 'bu', 'pak', 'halo', 'hai', 'hallo',
  'pagi', 'siang', 'sore', 'malam', 'terima', 'kasih', 'makasih', 'thanks', 'tolong', 'mohon', 'ya', 'iya', 'yah',
  'ga', 'gak', 'nggak', 'tidak', 'tdk', 'udah', 'sudah', 'sdh', 'belum', 'blm', 'mau', 'bisa', 'kok', 'sih', 'dong',
  'deh', 'nya', 'nih', 'tuh', 'jadi', 'juga', 'aja', 'saja', 'atau', 'kalau', 'kalo', 'karena', 'tapi', 'pada',
  'sama', 'lagi', 'masih', 'ok', 'oke', 'okay', 'the',
]);

const numberOr0 = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

function counts(value: unknown) {
  const out: Record<string, number> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
    if (/^[a-z0-9_]{1,30}$/.test(key) && numberOr0(count)) out[key] = numberOr0(count);
  }
  return out;
}

export function parseTemplate(id: string, value: unknown): ReplyTemplate | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!title || title.length > TEMPLATE_TITLE_MAX || !text || text.length > TEMPLATE_TEXT_MAX) return null;
  return { id, title, text, uses: numberOr0(data.uses), words: counts(data.words), statuses: counts(data.statuses) };
}

export function validateTemplate(input: { title: string; text: string }): string | null {
  const title = input.title.trim();
  const text = input.text.trim();
  if (!title || title.length > TEMPLATE_TITLE_MAX) return `Nama template wajib diisi, maksimal ${TEMPLATE_TITLE_MAX} karakter.`;
  if (!text || text.length > TEMPLATE_TEXT_MAX) return `Isi template wajib diisi, maksimal ${TEMPLATE_TEXT_MAX} karakter.`;
  return null;
}

// Meaningful words of a message, in order, without repeats.
export function keywords(text: string, max = WORDS_PER_MESSAGE) {
  const seen = new Set<string>();
  for (const word of normalize(text).split(' ')) {
    if (word.length < 3 || word.length > 30 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    seen.add(word);
    if (seen.size >= max) break;
  }
  return [...seen];
}

// Naive Bayes over staff habits, plus a bonus for words the template itself
// contains so a new template can be found before it has any history.
export function suggestTemplates(templates: ReplyTemplate[], context: ReplyContext, shown = SUGGESTIONS_SHOWN): Suggestion[] {
  if (!templates.length) return [];
  const words = keywords(context.buyerText);
  const totalUses = templates.reduce((sum, t) => sum + t.uses, 0);
  const vocabulary = new Set(templates.flatMap((t) => Object.keys(t.words)));
  const v = Math.max(vocabulary.size, 1);
  const statusCount = Object.keys(ORDER_STATUS_LABEL).length;

  const scored = templates.map((template) => {
    const own = new Set(normalize(`${template.title} ${template.text}`).split(' '));
    const wordTotal = Object.values(template.words).reduce((sum, n) => sum + n, 0);
    let score = Math.log((template.uses + 1) / (totalUses + templates.length));
    const learned: string[] = [];
    const matched: string[] = [];
    for (const word of words) {
      const seen = template.words[word] ?? 0;
      // Relative to an even spread, so unseen words neither help nor punish much.
      score += Math.log((seen + 1) / (wordTotal + v)) - Math.log(1 / v);
      if (seen) learned.push(word);
      if (own.has(word)) { score += 1.5; matched.push(word); }
    }
    const inStatus = context.status ? template.statuses[context.status] ?? 0 : 0;
    if (context.status) score += Math.log((inStatus + 1) / (template.uses + statusCount)) - Math.log(1 / statusCount);

    const status = context.status && ORDER_STATUS_LABEL[context.status];
    const reason = learned.length
      ? `Sering dipakai untuk “${learned.slice(0, 2).join('”, “')}”`
      : matched.length
        ? `Cocok dengan “${matched.slice(0, 2).join('”, “')}”`
        : inStatus
          ? `Sering dipakai saat status ${status}`
          : template.uses
            ? `Dipakai ${template.uses} kali`
            : 'Template baru';
    return { template, score, reason };
  });

  return scored
    .sort((a, b) => b.score - a.score || b.template.uses - a.template.uses || a.template.title.localeCompare(b.template.title, 'id'))
    .slice(0, shown);
}

export function sortTemplates(templates: ReplyTemplate[]) {
  return [...templates].sort((a, b) => b.uses - a.uses || a.title.localeCompare(b.title, 'id'));
}

export const templatesWithoutOrder = (templates: ReplyTemplate[]) =>
  templates.filter((template) => !PLACEHOLDERS.some((key) => template.text.includes(key)));

// Fills placeholders from the order. A missing waybill or courier gets a neutral phrase.
export function applyTemplate(text: string, context: ReplyContext) {
  const values: Record<(typeof PLACEHOLDERS)[number], string> = {
    '{pesanan}': context.orderId,
    '{status}': context.status ? ORDER_STATUS_LABEL[context.status] : '',
    '{resi}': context.waybill?.trim() || 'belum tersedia',
    '{kurir}': context.courier?.trim().toUpperCase() || 'kurir',
  };
  return PLACEHOLDERS.reduce((out, key) => out.split(key).join(values[key]), text);
}

// An empty draft takes the template; otherwise it goes on a new paragraph.
// Returns null when the result would not fit in one message.
export function insertIntoDraft(draft: string, text: string, max: number) {
  const next = draft.trim() ? `${draft.replace(/\s+$/, '')}\n\n${text}` : text;
  return next.length <= max ? next : null;
}

// Which buyer words one more use teaches a template. Words it already knows always
// count; new words stop being added once it knows LEARNED_WORDS_MAX of them.
export function wordsToLearn(template: ReplyTemplate, buyerText: string) {
  const all = keywords(buyerText);
  const known = all.filter((w) => w in template.words);
  const room = Math.max(0, LEARNED_WORDS_MAX - Object.keys(template.words).length);
  return [...known, ...all.filter((w) => !(w in template.words)).slice(0, room)];
}

/** Automatic replies and opening hours of the shop chat. functions/services/chat_auto.py sends them. */
export interface ChatFaq { q: string; a: string }
export interface ChatSettings {
  welcomeOn: boolean; welcomeText: string;
  awayOn: boolean; awayText: string;
  // 0 is Sunday; open and close are minutes after midnight in Jakarta.
  days: number[]; open: number; close: number;
  faqOn: boolean; faq: ChatFaq[];
}

export const CHAT_TEXT_MAX = 500;
export const FAQ_MAX = 10;
export const FAQ_QUESTION_MAX = 80;
export const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export const DEFAULT_CHAT: ChatSettings = {
  welcomeOn: false, welcomeText: 'Halo kak, terima kasih sudah menghubungi ZARQA. Pesan kakak sudah kami terima dan segera dibalas.',
  awayOn: false, awayText: 'Halo kak, toko sedang tutup. Pesan kakak kami balas saat jam kerja.',
  days: [1, 2, 3, 4, 5, 6], open: 8 * 60, close: 17 * 60, faqOn: false, faq: [],
};

const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const minutes = (value: unknown, fallback: number) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 1440 ? (value as number) : fallback);

/** null when the shop has not set up its chat yet. */
export function parseChatSettings(data: Record<string, unknown> | undefined): ChatSettings | null {
  if (!data) return null;
  return {
    welcomeOn: data.welcomeOn === true, welcomeText: text(data.welcomeText, DEFAULT_CHAT.welcomeText),
    awayOn: data.awayOn === true, awayText: text(data.awayText, DEFAULT_CHAT.awayText),
    days: Array.isArray(data.days) ? data.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : DEFAULT_CHAT.days,
    open: minutes(data.open, DEFAULT_CHAT.open), close: minutes(data.close, DEFAULT_CHAT.close),
    faqOn: data.faqOn === true,
    faq: Array.isArray(data.faq) ? data.faq.filter((f): f is ChatFaq => !!f && typeof f.q === 'string' && typeof f.a === 'string').slice(0, FAQ_MAX) : [],
  };
}

export function checkChatSettings(s: ChatSettings): string | null {
  if (s.welcomeOn && !s.welcomeText.trim()) return 'Isi balasan otomatis, atau matikan.';
  if (s.awayOn && !s.awayText.trim()) return 'Isi balasan di luar jam kerja, atau matikan.';
  if (Math.max(s.welcomeText.length, s.awayText.length) > CHAT_TEXT_MAX) return `Balasan otomatis paling panjang ${CHAT_TEXT_MAX} karakter.`;
  if (!s.days.length) return 'Pilih paling sedikit satu hari kerja.';
  if (!(s.open >= 0 && s.close <= 1440 && s.open < s.close)) return 'Jam tutup harus setelah jam buka.';
  if (s.faq.length > FAQ_MAX) return `Paling banyak ${FAQ_MAX} pertanyaan.`;
  for (const { q, a } of s.faq) {
    if (!q.trim() || q.trim().length > FAQ_QUESTION_MAX) return `Pertanyaan wajib diisi, paling panjang ${FAQ_QUESTION_MAX} karakter.`;
    if (!a.trim() || a.trim().length > CHAT_TEXT_MAX) return `Jawaban "${q.trim()}" wajib diisi, paling panjang ${CHAT_TEXT_MAX} karakter.`;
  }
  if (new Set(s.faq.map((f) => f.q.trim())).size !== s.faq.length) return 'Ada pertanyaan yang sama.';
  if (s.faqOn && !s.faq.length) return 'Tambah paling sedikit satu pertanyaan, atau matikan.';
  return null;
}

export const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}.${String(value % 60).padStart(2, '0')}`;

export function isShopOpen(s: ChatSettings, nowMs: number): boolean {
  const local = new Date(nowMs + 7 * 3600_000);
  const now = local.getUTCHours() * 60 + local.getUTCMinutes();
  return s.days.includes(local.getUTCDay()) && s.open <= now && now < s.close;
}

/** What the buyer reads under the shop name. */
export function hoursLabel(s: ChatSettings | null, nowMs: number): string {
  if (!s) return 'Membalas pada jam kerja';
  if (isShopOpen(s, nowMs)) return `Buka sampai ${clock(s.close)}`;
  const local = new Date(nowMs + 7 * 3600_000);
  const now = local.getUTCHours() * 60 + local.getUTCMinutes();
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const day = (local.getUTCDay() + ahead) % 7;
    if (s.days.includes(day) && (ahead > 0 || now < s.open)) return `Tutup, buka ${ahead === 0 ? 'hari ini' : ahead === 1 ? 'besok' : DAY_NAMES[day]} ${clock(s.open)}`;
  }
  return 'Tutup';
}

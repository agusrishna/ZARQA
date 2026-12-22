/** Pure helpers for the Shopee-style chat room. */
const JAKARTA_MS = 7 * 3600 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function jakartaDay(ms: number) {
  const d = new Date(ms + JAKARTA_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), key: `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}` };
}

/** "Hari ini", "Kemarin", "01 Des", or "01 Des 2025" for another year. */
export function dayLabel(ms: number, nowMs: number): string {
  const day = jakartaDay(ms);
  const today = jakartaDay(nowMs);
  if (day.key === today.key) return 'Hari ini';
  if (day.key === jakartaDay(nowMs - 86400_000).key) return 'Kemarin';
  const base = `${String(day.d).padStart(2, '0')} ${MONTHS[day.m]}`;
  return day.y === today.y ? base : `${base} ${day.y}`;
}

/** "15:10" in Jakarta time. */
export function clockLabel(ms: number): string {
  const d = new Date(ms + JAKARTA_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** Whether a day separator goes before each message. */
export function daySeparators(times: number[]): boolean[] {
  return times.map((ms, i) => i === 0 || jakartaDay(ms).key !== jakartaDay(times[i - 1]).key);
}

/** A buyer message counts as seen once staff have replied after it. An automatic reply does not count. */
export function seenByStaff(messages: Array<{ sender: string; at: number; auto?: string }>): boolean[] {
  let lastStaff = -Infinity;
  for (const m of messages) if (m.sender === 'staff' && !m.auto) lastStaff = Math.max(lastStaff, m.at);
  return messages.map(m => m.sender === 'buyer' && m.at <= lastStaff);
}

/** Product ids linked in a message, so the room can show them as cards. */
export function productIds(text: string): string[] {
  const ids = [...text.matchAll(/\/product\/([A-Za-z0-9_-]{1,64})(?![A-Za-z0-9_-])/g)].map(m => m[1]);
  return [...new Set(ids)].slice(0, 3);
}

/** Message text without the product links that are shown as cards. */
export function stripProductLinks(text: string) {
  return text.replace(/https?:\/\/\S+\/product\/[A-Za-z0-9_-]+/g, '').trim();
}

/** A buyer has one conversation with the shop. */
export const shopRoomId = (buyerId: string) => `shop-${buyerId}`;

/** A product, order or voucher shown inside a message. */
export interface ChatCard { type: 'product' | 'order' | 'voucher'; id: string }

// Previews and notices show these words in place of the card.
const CARD_TEXT: Record<ChatCard['type'], string> = { product: '🛍️ Produk', order: '📦 Pesanan', voucher: '🎟️ Voucher' };
export const cardText = (card: ChatCard, name = card.id) => `${CARD_TEXT[card.type]}: ${name}`.slice(0, 200);

interface ThreadPart { orderId: string; userId: string; lastText: string; lastSender: string; lastAt: number; awaitingReply: boolean; waitingCount?: number; buyerName?: string; orderIds?: string[] }

/**
 * One inbox row per buyer, newest first. Conversations used to be per order;
 * Functions fold the old rows in with the next message (order_chat.py).
 */
export function onePerBuyer<T extends ThreadPart>(threads: T[]): T[] {
  const rows = new Map<string, T>();
  for (const thread of [...threads].sort((a, b) => b.lastAt - a.lastAt)) {
    const own = [...(thread.orderIds ?? []), ...(thread.orderId.startsWith('shop-') ? [] : [thread.orderId])];
    const row = rows.get(thread.userId);
    if (!row) rows.set(thread.userId, { ...thread, orderIds: own });
    else {
      row.orderIds = [...new Set([...row.orderIds!, ...own])];
      row.awaitingReply ||= thread.awaitingReply;
      row.buyerName ??= thread.buyerName;
    }
  }
  return [...rows.values()];
}

/** Rows whose buyer name, order number or last message contains every word. */
export function searchThreads<T extends ThreadPart>(threads: T[], text: string): T[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return threads.filter((t) => {
    const all = `${t.buyerName ?? ''} ${(t.orderIds ?? []).join(' ')} ${t.lastText}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

export const EMOJIS = ['😊', '🙏', '👍', '😍', '🥰', '😁', '😂', '🤗', '🙂', '😅', '😢', '❤️', '✨', '🎉', '📦', '🛍️', '👗', '🧕', '✅', '❓'];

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

/** A buyer message counts as seen once ZARQA has replied after it. */
export function seenByStaff(messages: Array<{ sender: string; at: number }>): boolean[] {
  let lastStaff = -Infinity;
  for (const m of messages) if (m.sender === 'staff') lastStaff = Math.max(lastStaff, m.at);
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

/** A buyer's one conversation with the shop that is not about an order. */
export const shopRoomId = (buyerId: string) => `shop-${buyerId}`;
export const isShopRoom = (roomId: string) => roomId.startsWith('shop-');
/** Where a room's messages live. */
export const roomPath = (roomId: string) => (isShopRoom(roomId) ? `zarqa_shop_chats/${roomId.slice(5)}` : `orders/${roomId}`);

export function productShareText(name: string, origin: string, productId: string): string {
  return `Halo kak, mau tanya produk ini:\n${name}\n${origin}/product/${productId}`;
}

export const EMOJIS = ['😊', '🙏', '👍', '😍', '🥰', '😁', '😂', '🤗', '🙂', '😅', '😢', '❤️', '✨', '🎉', '📦', '🛍️', '👗', '🧕', '✅', '❓'];

/** How the Shopee-style inbox groups and dates buyer notices. */
export type NoticeKind = 'payment' | 'shipping' | 'return' | 'chat' | 'cart' | 'promo' | 'product';

// Order status notices sit in their own block at the top, like Shopee's "Status Pesanan".
export const ORDER_KINDS: NoticeKind[] = ['payment', 'shipping', 'return'];

export const UPDATE_TABS: Array<{ id: string; label: string; kinds: NoticeKind[] }> = [
  { id: 'top', label: 'Pilihan Teratas', kinds: ['promo', 'product', 'chat', 'cart'] },
  { id: 'promo', label: 'Promo ZARQA', kinds: ['promo'] },
  { id: 'product', label: 'Stok & Harga', kinds: ['product'] },
  { id: 'chat', label: 'Pesan', kinds: ['chat'] },
  { id: 'cart', label: 'Pengingat', kinds: ['cart'] },
];

export function isOrderNotice(kind: string) {
  return (ORDER_KINDS as string[]).includes(kind);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "21:51" for today, "19-12-2026 17:46" otherwise, in Jakarta time. */
export function noticeTime(date: Date, now: Date = new Date()): string {
  const jakarta = (d: Date) => new Date(d.getTime() + 7 * 3600 * 1000);
  const at = jakarta(date);
  const today = jakarta(now);
  const time = `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`;
  const sameDay = at.getUTCFullYear() === today.getUTCFullYear() && at.getUTCMonth() === today.getUTCMonth()
    && at.getUTCDate() === today.getUTCDate();
  return sameDay ? time : `${pad(at.getUTCDate())}-${pad(at.getUTCMonth() + 1)}-${at.getUTCFullYear()} ${time}`;
}

import { toEpochSeconds } from '@/lib/firestoreTime';
import { isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';
import type { StoredEntry } from '@/lib/seller/financeEntries';
import { MAX_PERIOD_DAYS, jakartaDate, jakartaDayStart, periodDays, type FinancePeriod } from '@/lib/seller/financePeriod';
import { PAYOUT_MAX, rupiah, type Payout } from '@/lib/seller/payouts';

/** What Midtrans and Biteship together still held at the end of `date`. Everything later is added up from there. */
export interface BalanceStart { date: string; amount: number }

export interface BalanceRow {
  id: string;
  kind: 'order' | 'cancelled' | 'refund' | 'fee' | 'payout' | 'topup';
  title: string;
  detail: string;
  amount: number;
  at: number;
  href?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const shiftDay = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const dayBefore = (day: string) => shiftDay(day, -1);

export function cleanBalanceStart(data: Record<string, unknown> | undefined): BalanceStart | null {
  return typeof data?.date === 'string' && DATE.test(data.date) && Number.isSafeInteger(data.amount) && (data.amount as number) >= 0
    ? { date: data.date, amount: data.amount as number } : null;
}

export function parseBalanceStart(form: { date: string; amount: string }, today: string): { start: BalanceStart } | { error: string } {
  if (!DATE.test(form.date) || form.date >= today) return { error: 'Pilih tanggal, paling lambat kemarin.' };
  const amount = rupiah(form.amount);
  if (!(amount >= 0 && amount <= PAYOUT_MAX)) return { error: 'Isi sisa dana dalam rupiah, misalnya 1.500.000. Isi 0 kalau kosong.' };
  return { start: { date: form.date, amount } };
}

/** The days counted on top of the start, or null when that is more than one report can read. */
export function balancePeriod(start: BalanceStart, today: string): FinancePeriod | null {
  const period = { from: shiftDay(start.date, 1), to: today };
  return periodDays(period) >= 1 && periodDays(period) <= MAX_PERIOD_DAYS ? period : null;
}

const noon = (day: string) => jakartaDayStart(day).getTime() / 1000 + 43_200;

/** Newest first. Amounts are signed from the point of view of the money still held by the providers. */
export function balanceRows(orders: Order[], entries: StoredEntry[], payouts: Payout[]): BalanceRow[] {
  const rows: BalanceRow[] = [];
  for (const order of orders) {
    const at = toEpochSeconds(order.payment.paid_at) ?? 0;
    const href = `/seller/orders/${encodeURIComponent(order.id)}`;
    const total = order.financials.total;
    rows.push({ id: order.id, kind: 'order', title: isCod(order) ? 'Pesanan COD' : 'Pesanan', detail: order.id, amount: total, at, href });
    // A refund the shop transferred itself came from the bank account, so the providers still pay out this order.
    if (order.status === 'cancelled' && order.refund?.method !== 'transfer') {
      rows.push({ id: `${order.id}-cancelled`, kind: 'cancelled', title: 'Pesanan dibatalkan', detail: order.id, amount: -total, at: Math.max(at, order.refund?.sent_at ?? at), href });
    }
  }
  for (const entry of entries) {
    if (entry.voided) continue;
    // Only refunds made through Midtrans lower its balance; hand-written ones were paid from the bank.
    if (entry.kind === 'refund' && entry.method === 'midtrans') {
      rows.push({ id: entry.id, kind: 'refund', title: 'Refund ke pembeli', detail: entry.orderId, amount: -entry.amount, at: noon(entry.date), href: `/seller/orders/${encodeURIComponent(entry.orderId)}` });
    } else if (entry.kind === 'gateway_fee') {
      rows.push({ id: entry.id, kind: 'fee', title: 'Biaya Midtrans', detail: entry.note, amount: -entry.amount, at: noon(entry.date) });
    } else if (entry.kind === 'courier' && entry.auto) {
      // Booked through Biteship, so it came out of the Biteship deposit.
      rows.push({ id: entry.id, kind: 'fee', title: 'Ongkir kurir', detail: entry.orderId, amount: -entry.amount, at: noon(entry.date) });
    } else if (entry.kind === 'topup') {
      rows.push({ id: entry.id, kind: 'topup', title: 'Isi saldo Biteship', detail: entry.note, amount: entry.amount, at: noon(entry.date) });
    }
  }
  for (const payout of payouts) {
    if (payout.voided) continue;
    rows.push({ id: payout.id, kind: 'payout', title: 'Masuk rekening', detail: payout.reference, amount: -payout.amount, at: noon(payout.date) });
    if (payout.fee) rows.push({ id: `${payout.id}-fee`, kind: 'fee', title: 'Biaya pencairan', detail: payout.reference, amount: -payout.fee, at: noon(payout.date) });
  }
  return rows.sort((a, b) => b.at - a.at);
}

/** open is the part from orders the buyer has not completed: it can still go back to them. */
export function shopBalance(start: BalanceStart, rows: BalanceRow[], orders: Order[]) {
  const sum = (kinds: BalanceRow['kind'][]) => rows.reduce((n, row) => n + (kinds.includes(row.kind) ? row.amount : 0), 0);
  return {
    total: start.amount + rows.reduce((n, row) => n + row.amount, 0),
    sales: sum(['order']), returned: sum(['cancelled', 'refund']), fees: sum(['fee']), paidOut: sum(['payout']), topups: sum(['topup']),
    open: orders.reduce((n, order) => n + (['paid', 'processing', 'shipped'].includes(order.status) ? order.financials.total : 0), 0),
  };
}

export const yesterday = (now: Date) => dayBefore(jakartaDate(now));

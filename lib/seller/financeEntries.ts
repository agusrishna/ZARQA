import { PAYOUT_MAX, rupiah } from '@/lib/seller/payouts';

/** Money that left the shop outside the order totals, written down by hand. */
export const ENTRY_KINDS = [
  { id: 'refund', label: 'Refund ke pembeli', hint: 'Untuk retur atau pengembalian sebagian. Pesanan yang dibatalkan penuh sudah dikurangi otomatis.' },
  { id: 'gateway_fee', label: 'Biaya Midtrans', hint: 'Biaya yang sudah kamu tulis di Pencairan dana ikut dihitung, jadi jangan dicatat dua kali.' },
  { id: 'courier', label: 'Ongkir ke kurir', hint: 'Biaya kirim yang benar-benar ditagih Biteship atau kurir.' },
  { id: 'other', label: 'Biaya lain', hint: 'Misalnya kemasan atau iklan.' },
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number]['id'];

export interface FinanceEntry { kind: EntryKind; date: string; amount: number; orderId: string; note: string }
// method is set on refunds the server recorded: how the buyer got the money back.
export interface StoredEntry extends FinanceEntry { id: string; voided: boolean; method?: 'midtrans' | 'transfer' }
export interface EntryForm { kind: EntryKind; date: string; amount: string; orderId: string; note: string }

export function parseEntry(form: EntryForm, today: string): { entry: FinanceEntry } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date > today) return { error: 'Pilih tanggal, paling lambat hari ini.' };
  const amount = rupiah(form.amount);
  if (!(amount > 0 && amount <= PAYOUT_MAX)) return { error: 'Isi jumlah dalam rupiah, misalnya 25.000.' };
  const orderId = form.orderId.trim();
  if (orderId.length > 60 || orderId.includes('/')) return { error: 'Nomor pesanan tidak valid.' };
  const note = form.note.trim();
  if (note.length > 200) return { error: 'Catatan paling panjang 200 karakter.' };
  if (form.kind === 'other' && !note) return { error: 'Tulis catatan untuk biaya lain.' };
  return { entry: { kind: form.kind, date: form.date, amount, orderId, note } };
}

export function entryTotals(entries: StoredEntry[]) {
  const totals: Record<EntryKind, number> = { refund: 0, gateway_fee: 0, courier: 0, other: 0 };
  for (const entry of entries) if (!entry.voided) totals[entry.kind] += entry.amount;
  return totals;
}

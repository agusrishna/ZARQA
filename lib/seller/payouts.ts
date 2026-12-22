/** Payouts from Midtrans to the shop's bank account, written down by hand from the bank statement. */
export interface PayoutEntry { date: string; amount: number; fee: number; reference: string; note: string }
export interface Payout extends PayoutEntry { id: string; createdBy: string; voided: boolean }
export interface PayoutForm { date: string; amount: string; fee: string; reference: string; note: string }

export const PAYOUT_MAX = 10_000_000_000;

export function rupiah(value: string) {
  const text = value.trim();
  // 1500000, 1.500.000 or Rp 1.500.000; anything else is refused, not guessed.
  const digits = text.replace(/^rp\s*/i, '');
  return /^(\d+|\d{1,3}(\.\d{3})+)$/.test(digits) ? Number(digits.replaceAll('.', '')) : NaN;
}

export function parsePayout(form: PayoutForm, today: string): { entry: PayoutEntry } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date > today) return { error: 'Pilih tanggal dana masuk, paling lambat hari ini.' };
  const amount = rupiah(form.amount);
  if (!(amount > 0 && amount <= PAYOUT_MAX)) return { error: 'Isi jumlah dana masuk dalam rupiah, misalnya 1.500.000.' };
  const fee = form.fee.trim() ? rupiah(form.fee) : 0;
  if (!(fee >= 0 && fee <= PAYOUT_MAX)) return { error: 'Isi biaya dalam rupiah, atau kosongkan.' };
  const reference = form.reference.trim();
  if (!reference || reference.length > 60) return { error: 'Isi nomor referensi pencairan, paling panjang 60 karakter.' };
  const note = form.note.trim();
  if (note.length > 200) return { error: 'Catatan paling panjang 200 karakter.' };
  return { entry: { date: form.date, amount, fee, reference, note } };
}

export function payoutTotals(payouts: Payout[]) {
  const kept = payouts.filter((payout) => !payout.voided);
  return { count: kept.length, amount: kept.reduce((n, p) => n + p.amount, 0), fee: kept.reduce((n, p) => n + p.fee, 0) };
}

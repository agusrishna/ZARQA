'use client';

import { useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { DuplicatePayoutError, MAX_PAYOUTS, addPayout, usePayouts, voidPayout } from '@/lib/data/payouts';
import { PERIOD_PRESETS, formatPeriod, jakartaDate, presetPeriod, type PeriodPreset } from '@/lib/seller/financePeriod';
import { summarizePaidOrders } from '@/lib/seller/financeSummary';
import { parsePayout, payoutTotals, type PayoutForm } from '@/lib/seller/payouts';
import { formatRupiah } from '@/lib/format';
import { Card, CardTitle, EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

const field = 'mt-1 min-h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900';

export default function SellerPayoutsPage() {
  const { user } = useAuth();
  const { hasRole, loading } = useRole();
  const allowed = hasRole('finance');
  const [opened] = useState(() => new Date());
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const period = presetPeriod(preset, opened);
  const { data: payouts, isError, refetch } = usePayouts(period, allowed);
  const paid = usePaidOrdersInPeriod(period, allowed);
  const empty: PayoutForm = { date: jakartaDate(opened), amount: '', fee: '', reference: '', note: '' };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState('');

  if (loading) return <Loading />;
  if (!allowed || !user) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;
  const uid = user.uid;
  const totals = payouts && payoutTotals(payouts);
  const sales = paid.orders && summarizePaidOrders(paid.orders, period);

  function set(name: keyof PayoutForm, value: string) { setForm({ ...form, [name]: value }); setMessage(null); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parsePayout(form, jakartaDate(new Date()));
    if ('error' in parsed) { setMessage({ ok: false, text: parsed.error }); return; }
    setSaving(true);
    try {
      await addPayout(parsed.entry, uid);
      setForm(empty);
      setMessage({ ok: true, text: 'Pencairan dicatat.' });
      void refetch();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof DuplicatePayoutError ? 'Nomor referensi ini sudah dicatat.' : 'Pencairan belum tersimpan. Coba lagi.' });
    } finally {
      setSaving(false);
    }
  }

  async function cancel(id: string) {
    setConfirming('');
    try {
      await voidPayout(id, uid);
      void refetch();
    } catch {
      setMessage({ ok: false, text: 'Catatan belum dibatalkan. Coba lagi.' });
    }
  }

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Pencairan dana</h1>
      <label><span className="sr-only">Periode</span>
        <select value={preset} onChange={(event) => setPreset(event.target.value as PeriodPreset)} className={field}>
          {PERIOD_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select></label>
      <Card label="Ringkasan pencairan">
        <p className="text-sm text-neutral-700">Dana masuk rekening</p>
        <p className="mt-1 text-3xl font-semibold text-neutral-900">{totals ? formatRupiah(totals.amount) : '–'}</p>
        <dl className="mt-3 grid gap-1 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-neutral-700">Biaya yang dicatat</dt><dd className="tabular-nums">{totals ? formatRupiah(totals.fee) : '–'}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-neutral-700">Pembayaran pembeli, setelah pembatalan</dt><dd className="tabular-nums">{sales ? formatRupiah(sales.paid.total - sales.cancelledAfterPayment.total) : '–'}</dd></div>
          {!!sales?.paid.codTotal && <div className="flex justify-between gap-2"><dt className="text-neutral-700">Termasuk COD, dicairkan Biteship</dt><dd className="tabular-nums">{formatRupiah(sales.paid.codTotal)}</dd></div>}
        </dl>
        <p className="mt-2 text-xs text-neutral-600">{formatPeriod(period)}. Dana biasanya masuk beberapa hari setelah pembeli membayar, jadi kedua angka ini wajar berbeda.</p>
        {paid.error && <p role="alert" className="mt-1 text-xs text-red-700">{paid.error}</p>}
      </Card>
      <Card label="Catat pencairan">
        <CardTitle>Catat pencairan</CardTitle>
        <p className="mt-1 text-xs text-neutral-600">Salin dari mutasi rekening atau laporan Midtrans, atau laporan Biteship untuk COD. Halaman ini hanya mencatat dan tidak memindahkan uang.</p>
        <form onSubmit={save} className="mt-3 grid grid-cols-1 gap-3 text-sm text-neutral-700 sm:grid-cols-2">
          <label>Tanggal dana masuk<input type="date" required max={jakartaDate(opened)} value={form.date} onChange={(e) => set('date', e.target.value)} className={field} /></label>
          <label>Jumlah masuk rekening<input required inputMode="numeric" placeholder="1.500.000" value={form.amount} onChange={(e) => set('amount', e.target.value)} className={field} /></label>
          <label>Biaya (opsional)<input inputMode="numeric" value={form.fee} onChange={(e) => set('fee', e.target.value)} className={field} /></label>
          <label>Nomor referensi<input required maxLength={60} value={form.reference} onChange={(e) => set('reference', e.target.value)} className={field} /></label>
          <label className="sm:col-span-2">Catatan (opsional)<input maxLength={200} value={form.note} onChange={(e) => set('note', e.target.value)} className={field} /></label>
          <button type="submit" disabled={saving} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50 sm:justify-self-start">{saving ? 'Menyimpan…' : 'Simpan catatan'}</button>
        </form>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-accent' : 'text-red-700'}`}>{message.text}</p>}
      </Card>
      {isError ? <ErrorNote onRetry={() => { void refetch(); }}>Catatan pencairan belum dapat dimuat.</ErrorNote> : !payouts ? <Loading>Memuat pencairan…</Loading> : payouts.length === 0 ? <EmptyState title="Belum ada pencairan yang dicatat">{formatPeriod(period)}</EmptyState> : (
        <Card label="Riwayat pencairan" className="py-1">
          <ul>
            {payouts.map((payout) => (
              <li key={payout.id} className="flex items-start gap-3 border-b border-neutral-100 py-3 text-sm last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block text-neutral-900">{formatPeriod({ from: payout.date, to: payout.date })}</span>
                  <span className="block truncate font-mono text-xs text-neutral-600">{payout.reference}</span>
                  {payout.note && <span className="block break-words text-xs text-neutral-600">{payout.note}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <strong className={`block font-semibold ${payout.voided ? 'text-neutral-500 line-through' : 'text-accent'}`}>{formatRupiah(payout.amount)}</strong>
                  {payout.voided ? <span className="text-xs text-neutral-600">Dibatalkan</span>
                    : confirming === payout.id ? <span className="flex gap-3 text-xs"><button type="button" onClick={() => void cancel(payout.id)} className="py-1 font-medium text-red-700">Ya, batalkan</button><button type="button" onClick={() => setConfirming('')} className="py-1 text-neutral-700">Tidak</button></span>
                      : <button type="button" aria-label={`Batalkan catatan ${payout.reference}`} onClick={() => setConfirming(payout.id)} className="py-1 text-xs text-neutral-600 underline">Salah catat?</button>}
                </span>
              </li>
            ))}
          </ul>
          {payouts.length >= MAX_PAYOUTS && <p className="py-2 text-xs text-neutral-600">Hanya {MAX_PAYOUTS} catatan terbaru yang ditampilkan dan dijumlahkan. Pilih periode yang lebih pendek.</p>}
        </Card>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { EntryOrderError, MAX_ENTRIES, addFinanceEntry, useFinanceEntries, voidFinanceEntry } from '@/lib/data/financeEntries';
import { ENTRY_KINDS, costTotal, entryTotals, parseEntry, type EntryForm, type EntryKind } from '@/lib/seller/financeEntries';
import { PERIOD_PRESETS, formatPeriod, jakartaDate, presetPeriod, type PeriodPreset } from '@/lib/seller/financePeriod';
import { formatRupiah } from '@/lib/format';
import { FeeRates } from '@/components/seller/FeeRates';
import { Card, CardTitle, EmptyState, ErrorNote, Loading } from '@/components/seller/SellerUi';

const field = 'mt-1 min-h-10 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900';
const labelOf = (kind: EntryKind) => ENTRY_KINDS.find((k) => k.id === kind)?.label ?? kind;

export default function SellerCostsPage() {
  const { user } = useAuth();
  const { hasRole, isOwner, loading } = useRole();
  const allowed = hasRole('finance');
  const queries = useQueryClient();
  const [opened] = useState(() => new Date());
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const period = presetPeriod(preset, opened);
  const { data: entries, isError, refetch } = useFinanceEntries(period, allowed);
  const [form, setForm] = useState<EntryForm>({ kind: 'refund', date: jakartaDate(opened), amount: '', orderId: '', note: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState('');

  if (loading) return <Loading />;
  if (!allowed || !user) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;
  const uid = user.uid;
  const totals = entries && entryTotals(entries);
  const refresh = () => queries.invalidateQueries({ queryKey: ['finance-entries'] });

  function set(patch: Partial<EntryForm>) { setForm({ ...form, ...patch }); setMessage(null); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseEntry(form, jakartaDate(new Date()));
    if ('error' in parsed) { setMessage({ ok: false, text: parsed.error }); return; }
    setSaving(true);
    try {
      await addFinanceEntry(parsed.entry, uid);
      setForm({ ...form, amount: '', orderId: '', note: '' });
      setMessage({ ok: true, text: 'Catatan disimpan.' });
      void refresh();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof EntryOrderError ? cause.message : 'Catatan belum tersimpan. Coba lagi.' });
    } finally {
      setSaving(false);
    }
  }

  async function cancel(id: string) {
    setConfirming('');
    try {
      await voidFinanceEntry(id, uid);
      void refresh();
    } catch {
      setMessage({ ok: false, text: 'Catatan belum dibatalkan. Coba lagi.' });
    }
  }

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Refund dan biaya</h1>
      <label><span className="sr-only">Periode</span>
        <select value={preset} onChange={(event) => setPreset(event.target.value as PeriodPreset)} className={field}>
          {PERIOD_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select></label>
      <Card label="Ringkasan biaya">
        <p className="text-sm text-neutral-700">Total dicatat</p>
        <p className="mt-1 text-3xl font-semibold text-neutral-900">{totals ? formatRupiah(costTotal(totals)) : '–'}</p>
        <dl className="mt-3 grid gap-1 text-sm">
          {ENTRY_KINDS.map(({ id, label }) => <div key={id} className="flex justify-between gap-2"><dt className="text-neutral-700">{label}</dt><dd className="tabular-nums">{totals ? formatRupiah(totals[id]) : '–'}</dd></div>)}
        </dl>
        <p className="mt-2 text-xs text-neutral-600">{formatPeriod(period)}, menurut tanggal catatan.</p>
      </Card>
      <Card label="Tambah catatan">
        <CardTitle>Tambah catatan</CardTitle>
        <p className="mt-1 text-xs text-neutral-600">Refund retur, ongkir Biteship, dan biaya Midtrans (kalau tarifnya diisi) tercatat otomatis di sini. Tambahkan sendiri hanya refund yang dilakukan di luar ZARQA.</p>
        <form onSubmit={save} className="mt-3 grid grid-cols-1 gap-3 text-sm text-neutral-700 sm:grid-cols-2">
          <label className="sm:col-span-2">Jenis
            <select value={form.kind} onChange={(e) => set({ kind: e.target.value as EntryKind })} aria-describedby="entry-kind-hint" className={field}>
              {ENTRY_KINDS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
            <span id="entry-kind-hint" className="mt-1 block text-xs text-neutral-600">{ENTRY_KINDS.find((k) => k.id === form.kind)?.hint}</span>
          </label>
          <label>Tanggal<input type="date" required max={jakartaDate(opened)} value={form.date} onChange={(e) => set({ date: e.target.value })} className={field} /></label>
          <label>Jumlah<input required inputMode="numeric" placeholder="25.000" value={form.amount} onChange={(e) => set({ amount: e.target.value })} className={field} /></label>
          <label className="sm:col-span-2">Nomor pesanan (opsional)<input maxLength={60} placeholder="ORD-…" value={form.orderId} onChange={(e) => set({ orderId: e.target.value })} className={field} /></label>
          <label className="sm:col-span-2">Catatan{form.kind === 'other' ? '' : ' (opsional)'}<input maxLength={200} value={form.note} onChange={(e) => set({ note: e.target.value })} className={field} /></label>
          <button type="submit" disabled={saving} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50 sm:justify-self-start">{saving ? 'Menyimpan…' : 'Simpan catatan'}</button>
        </form>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-accent' : 'text-red-700'}`}>{message.text}</p>}
      </Card>
      {isOwner && (
        <details>
          <summary className="min-h-12 cursor-pointer rounded-xl bg-white px-4 py-3 text-sm font-semibold text-neutral-900">Atur tarif biaya Midtrans (cukup sekali)</summary>
          <div className="mt-3"><FeeRates /></div>
        </details>
      )}
      {isError ? <ErrorNote onRetry={() => { void refetch(); }}>Catatan belum dapat dimuat.</ErrorNote> : !entries ? <Loading>Memuat catatan…</Loading> : entries.length === 0 ? <EmptyState title="Belum ada refund atau biaya yang dicatat">{formatPeriod(period)}</EmptyState> : (
        <Card label="Riwayat catatan" className="py-1">
          <ul>
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 border-b border-neutral-100 py-3 text-sm last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block text-neutral-900">{labelOf(entry.kind)}</span>
                  <span className="block text-xs text-neutral-600">{formatPeriod({ from: entry.date, to: entry.date })}</span>
                  {entry.orderId && <Link href={`/seller/orders/${encodeURIComponent(entry.orderId)}`} className="block truncate font-mono text-xs text-accent underline">{entry.orderId}</Link>}
                  {entry.note && <span className="block break-words text-xs text-neutral-600">{entry.note}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <strong className={`block font-semibold ${entry.voided ? 'text-neutral-500 line-through' : 'text-neutral-900'}`}>{formatRupiah(entry.amount)}</strong>
                  {entry.voided ? <span className="text-xs text-neutral-600">Dibatalkan</span>
                    : confirming === entry.id ? <span className="flex gap-3 text-xs"><button type="button" onClick={() => void cancel(entry.id)} className="py-1 font-medium text-red-700">Ya, batalkan</button><button type="button" onClick={() => setConfirming('')} className="py-1 text-neutral-700">Tidak</button></span>
                      : <button type="button" aria-label={`Batalkan catatan ${labelOf(entry.kind)} ${formatRupiah(entry.amount)}`} onClick={() => setConfirming(entry.id)} className="py-1 text-xs text-neutral-600 underline">Salah catat?</button>}
                </span>
              </li>
            ))}
          </ul>
          {entries.length >= MAX_ENTRIES && <p className="py-2 text-xs text-neutral-600">Hanya {MAX_ENTRIES} catatan terbaru yang ditampilkan dan dijumlahkan. Pilih periode yang lebih pendek.</p>}
        </Card>
      )}
    </div>
  );
}

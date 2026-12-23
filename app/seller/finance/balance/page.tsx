'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, ExternalLink } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useRole } from '@/lib/auth/useRole';
import { MAX_ENTRIES, useFinanceEntries } from '@/lib/data/financeEntries';
import { useOpenIncome } from '@/lib/data/income';
import { usePaidOrdersInPeriod } from '@/lib/data/paidOrders';
import { MAX_PAYOUTS, usePayouts } from '@/lib/data/payouts';
import { saveBalanceStart, useBalanceStart } from '@/lib/data/shopBalance';
import { formatPeriod, jakartaDate } from '@/lib/seller/financePeriod';
import { balancePeriod, balanceRows, parseBalanceStart, shopBalance, yesterday, type BalanceStart } from '@/lib/seller/shopBalance';
import { formatRupiah } from '@/lib/format';
import { Card, CardTitle, EmptyState, ErrorNote, Loading, TabButton } from '@/components/seller/SellerUi';

const PAGE = 25;
const field = 'mt-1 min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900';
const day = (date: string) => formatPeriod({ from: date, to: date });

function StartForm({ now, uid, onSaved }: { now: Date; uid: string; onSaved: () => void }) {
  const [form, setForm] = useState({ date: yesterday(now), amount: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = parseBalanceStart(form, jakartaDate(new Date()));
    if ('error' in parsed) return setError(parsed.error);
    setSaving(true);
    setError('');
    try {
      await saveBalanceStart(parsed.start, uid);
      onSaved();
    } catch {
      setError('Saldo belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-3 grid grid-cols-1 gap-3 text-sm text-neutral-700 sm:grid-cols-2">
      <label>Akhir hari<input type="date" required max={yesterday(now)} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} className={field} /></label>
      <label>Sisa dana di Midtrans dan Biteship<input required inputMode="numeric" placeholder="0" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} className={field} /></label>
      <p className="text-xs text-neutral-600 sm:col-span-2">Jumlahkan dana yang belum cair di kedua dashboard pada akhir hari itu. Pesanan, refund, dan pencairan sesudahnya dihitung otomatis dari catatan ZARQA.</p>
      <button type="submit" disabled={saving} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50 sm:justify-self-start">{saving ? 'Menyimpan…' : 'Simpan saldo'}</button>
      {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
    </form>
  );
}

function OneAccount() {
  return (
    <Card label="Satu rekening untuk semua dana">
      <CardTitle>Satu rekening untuk semua dana</CardTitle>
      <p className="mt-1 text-sm text-neutral-700">Daftarkan rekening bank yang sama di kedua layanan, supaya semua uang toko berakhir di satu tempat.</p>
      <ul className="mt-2 divide-y divide-neutral-100 text-sm">
        {[
          { name: 'Midtrans', detail: 'Pembayaran online. Atur jadwal pencairan otomatis di sana.', href: 'https://dashboard.midtrans.com' },
          { name: 'Biteship', detail: 'Uang COD. Tarik dari dashboard Biteship setelah paket diterima.', href: 'https://dashboard.biteship.com' },
        ].map(({ name, detail, href }) => (
          <li key={name}><a href={href} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1"><span className="block font-medium text-neutral-900">{name}</span><span className="block text-xs text-neutral-600">{detail}</span></span>
            <span className="flex shrink-0 items-center gap-1 text-accent">Buka<ExternalLink size={14} aria-hidden="true" /></span>
          </a></li>
        ))}
      </ul>
    </Card>
  );
}

function Balance({ start, now, uid, onChanged }: { start: BalanceStart; now: Date; uid: string; onChanged: () => void }) {
  const counted = balancePeriod(start, jakartaDate(now));
  const period = counted ?? { from: jakartaDate(now), to: jakartaDate(now) };
  const paid = usePaidOrdersInPeriod(period, !!counted);
  const entries = useFinanceEntries(period, !!counted);
  const payouts = usePayouts(period, !!counted);
  const open = useOpenIncome(true);
  const [tab, setTab] = useState<'all' | 'in' | 'out'>('all');
  const [shown, setShown] = useState(PAGE);
  const [matching, setMatching] = useState(false);

  const ready = !!counted && !!paid.orders && !!entries.data && !!payouts.data;
  const rows = ready ? balanceRows(paid.orders!, entries.data!, payouts.data!) : [];
  const balance = ready ? shopBalance(start, rows, paid.orders!) : null;
  const cut = (entries.data?.length ?? 0) >= MAX_ENTRIES || (payouts.data?.length ?? 0) >= MAX_PAYOUTS;
  const error = paid.error || (entries.isError || payouts.isError ? 'Catatan keuangan belum dapat dimuat.' : '');
  const codOnTheWay = open.data?.orders.filter((order) => order.payment.status === 'cod').reduce((n, order) => n + order.financials.total, 0);
  const list = rows.filter((row) => tab === 'all' || (row.amount > 0) === (tab === 'in'));
  const lines: Array<[string, number]> = balance ? [
    [`Sisa dana ${day(start.date)}`, start.amount], ['Pembayaran pesanan', balance.sales], ['Dibatalkan dan refund', balance.returned],
    ['Biaya yang dicatat', balance.fees], ...(balance.topups ? [['Isi saldo Biteship', balance.topups] as [string, number]] : []), ['Sudah masuk rekening', balance.paidOut],
  ] : [];

  return (
    <>
      <Card label="Saldo toko">
        <p className="text-sm text-neutral-700">Perkiraan dana yang belum cair</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums text-neutral-900">{balance ? formatRupiah(balance.total) : '–'}</p>
        <p className="mt-1 text-xs text-neutral-600">Gabungan Midtrans dan Biteship menurut catatan ZARQA. Angka pastinya ada di dashboard mereka.</p>
        <Link href="/seller/finance/payouts" className="mt-3 flex min-h-11 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-white">Catat dana masuk rekening</Link>
        {balance && (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-neutral-100 pt-3 text-sm">
              <div><dt className="text-xs text-neutral-600">Dari pesanan belum selesai</dt><dd className="font-semibold tabular-nums text-neutral-900">{formatRupiah(balance.open)}</dd></div>
              <div><dt className="text-xs text-neutral-600">COD di perjalanan, belum dihitung</dt><dd className="font-semibold tabular-nums text-neutral-900">{codOnTheWay === undefined ? '–' : formatRupiah(codOnTheWay)}</dd></div>
            </dl>
            <dl className="mt-3 grid gap-1 border-t border-neutral-100 pt-3 text-sm">
              {lines.map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt className="text-neutral-700">{label}</dt><dd className="tabular-nums text-neutral-900">{formatRupiah(value)}</dd></div>)}
            </dl>
          </>
        )}
        {balance && balance.total < 0 && <p role="status" className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-neutral-900">Catatan dana masuk lebih besar dari pembayaran yang dihitung. Cocokkan saldo dengan dashboard Midtrans dan Biteship.</p>}
        {!counted && <p role="status" className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-neutral-900">Saldo terakhir dicocokkan {day(start.date)}. Cocokkan lagi supaya perhitungannya bisa dilanjutkan.</p>}
        {cut && <p role="status" className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-neutral-900">Catatannya terlalu banyak untuk dihitung sekaligus. Cocokkan saldo dengan tanggal yang lebih baru.</p>}
        {matching || !counted ? <StartForm now={now} uid={uid} onSaved={() => { setMatching(false); onChanged(); }} />
          : <button type="button" onClick={() => setMatching(true)} className="mt-2 min-h-10 text-sm text-accent underline">Angkanya beda? Cocokkan saldo</button>}
      </Card>
      <OneAccount />
      {counted && (
        <section aria-label="Transaksi" className="grid grid-cols-1 gap-3">
          <div role="tablist" aria-label="Arah transaksi" className="flex rounded-xl bg-white">
            {([['all', 'Semua'], ['in', 'Uang masuk'], ['out', 'Uang keluar']] as const).map(([id, label]) => (
              <TabButton key={id} active={tab === id} onClick={() => { setTab(id); setShown(PAGE); }}>{label}</TabButton>
            ))}
          </div>
          {error ? <ErrorNote onRetry={() => { void paid.refetch(); void entries.refetch(); void payouts.refetch(); }}>{error}</ErrorNote>
            : !ready ? <Loading>Menghitung saldo…</Loading> : list.length === 0 ? <EmptyState title="Belum ada transaksi">Sejak {day(start.date)}</EmptyState> : (
              <Card label="Transaksi terakhir" className="py-1">
                <ul>
                  {list.slice(0, shown).map((row) => {
                    const incoming = row.amount > 0;
                    const body = (
                      <>
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${incoming ? 'bg-accent-soft text-accent' : 'bg-neutral-100 text-neutral-700'}`}>{incoming ? <ArrowDownLeft size={18} aria-hidden="true" /> : <ArrowUpRight size={18} aria-hidden="true" />}</span>
                        <span className="min-w-0 flex-1 text-sm"><span className="block text-neutral-900">{row.title}</span>
                          {row.detail && <span className="block truncate font-mono text-xs text-neutral-600">{row.detail}</span>}
                          <span className="block text-xs text-neutral-600">{day(jakartaDate(new Date(row.at * 1000)))}</span></span>
                        <strong className={`shrink-0 text-sm font-semibold tabular-nums ${incoming ? 'text-accent' : 'text-neutral-900'}`}>{incoming && '+'}{formatRupiah(row.amount)}</strong>
                      </>
                    );
                    return <li key={row.id} className="border-b border-neutral-100 last:border-b-0">{row.href ? <Link href={row.href} className="flex items-center gap-3 py-3">{body}</Link> : <div className="flex items-center gap-3 py-3">{body}</div>}</li>;
                  })}
                </ul>
                {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full py-3 text-sm font-medium text-accent">Muat lebih banyak</button>}
              </Card>
            )}
        </section>
      )}
    </>
  );
}

export default function ShopBalancePage() {
  const { user } = useAuth();
  const { hasRole, loading } = useRole();
  const allowed = hasRole('finance');
  const [now] = useState(() => new Date());
  const start = useBalanceStart(allowed);

  if (loading) return <Loading />;
  if (!allowed || !user) return <p className="text-neutral-700">Halaman ini khusus owner dan staf keuangan.</p>;
  const reload = () => { void start.refetch(); };

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-3">
      <h1 className="text-lg font-semibold text-neutral-900 max-lg:sr-only">Saldo toko</h1>
      {start.isError ? <ErrorNote onRetry={reload}>Saldo toko belum dapat dimuat.</ErrorNote>
        : start.data === undefined ? <Loading />
          : start.data ? <Balance key={start.data.date + start.data.amount} start={start.data} now={now} uid={user.uid} onChanged={reload} />
            : (
              <>
                <Card label="Mulai saldo toko">
                  <CardTitle>Mulai saldo toko</CardTitle>
                  <p className="mt-1 text-sm text-neutral-700">Isi sekali sebagai titik awal. Setelah itu kamu melihat satu angka gabungan untuk dana yang belum masuk rekening.</p>
                  <StartForm now={now} uid={user.uid} onSaved={reload} />
                </Card>
                <OneAccount />
              </>
            )}
    </div>
  );
}

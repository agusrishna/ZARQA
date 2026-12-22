'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { formatRupiah } from '@/lib/format';
import { ATTRIBUTION_CHANNELS, lastUtcDates, mergeCells, totalsOf, type AttributionRow } from '@/lib/seller/attribution';

const RANGES = [7, 30] as const;
const startedAt = () => Date.now();

function Table({ title, rows, total, label, empty }: { title: string; rows: AttributionRow[]; total: number; label: (key: string) => string; empty: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="font-semibold text-neutral-900">{title}</h2>
      {rows.length ? (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="text-left text-xs text-neutral-600"><th className="py-1 font-medium">Sumber</th><th className="py-1 text-right font-medium">Pesanan</th><th className="py-1 text-right font-medium">Pendapatan</th><th className="py-1 text-right font-medium">Porsi</th></tr></thead>
          <tbody className="divide-y divide-neutral-200">
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="py-2">{label(row.key)}</td>
                <td className="py-2 text-right">{row.orders.toLocaleString('id-ID')}</td>
                <td className="py-2 text-right">{formatRupiah(row.revenue)}</td>
                <td className="py-2 text-right text-neutral-600">{total ? `${Math.round((row.revenue / total) * 1000) / 10}%` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="mt-3 text-sm text-neutral-700">{empty}</p>}
    </div>
  );
}

export default function AttributionPage() {
  const { isOwner, loading: roleLoading } = useRole();
  const [range, setRange] = useState<(typeof RANGES)[number]>(7);
  const [now] = useState(startedAt);
  const [days, setDays] = useState<Array<Record<string, unknown> | undefined> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (roleLoading || !isOwner) return;
    let active = true;
    Promise.all(lastUtcDates(range, now).map((date) => getDoc(doc(db, 'zarqa_attribution_daily', date)).then((s) => s.data())))
      .then((result) => { if (active) { setDays(result); setError(''); } })
      .catch(() => { if (active) setError('Data atribusi belum dapat dimuat.'); });
    return () => { active = false; };
  }, [range, now, isOwner, roleLoading]);

  if (roleLoading) return <p role="status">Memuat…</p>;
  if (!isOwner) return <p className="text-sm text-neutral-700">Atribusi promosi hanya untuk owner.</p>;

  const total = days ? totalsOf(days) : { orders: 0, revenue: 0 };
  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Atribusi promosi</h1>
          <p className="text-sm text-neutral-600">Pesanan lunas menurut sumber terakhir yang membawa pembeli (30 hari), kampanye utm, dan voucher. Tanggal menurut UTC saat pesanan dibuat.</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Rentang">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => { setDays(null); setRange(r); }}
              className={`rounded-md border px-3 py-1 text-sm ${range === r ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300'}`}>{r} hari</button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {!error && !days && <p role="status" className="text-sm text-neutral-600">Memuat atribusi…</p>}
      {days && (
        <>
          <p className="text-sm text-neutral-800">{total.orders.toLocaleString('id-ID')} pesanan lunas · {formatRupiah(total.revenue)}</p>
          <Table title="Kanal" rows={mergeCells(days, 'channels')} total={total.revenue} label={(k) => ATTRIBUTION_CHANNELS[k] ?? k} empty="Belum ada pesanan lunas tercatat." />
          <div className="grid gap-5 md:grid-cols-2">
            <Table title="Kampanye (utm_campaign)" rows={mergeCells(days, 'campaigns')} total={total.revenue} label={(k) => k} empty="Belum ada pesanan dari tautan berkampanye." />
            <Table title="Voucher" rows={mergeCells(days, 'vouchers')} total={total.revenue} label={(k) => k.toUpperCase()} empty="Belum ada pesanan memakai voucher." />
          </div>
          <p className="text-xs text-neutral-600">Tambahkan <code>?utm_source=instagram&amp;utm_campaign=nama-kampanye</code> pada tautan promosi supaya pesanannya tercatat di sini. Pesanan sebelum fitur ini aktif tidak memiliki sumber.</p>
        </>
      )}
    </section>
  );
}

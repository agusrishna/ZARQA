'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useLoyaltySettings, usePointBalance, usePointLedger } from '@/lib/data/loyalty';
import { formatRupiah } from '@/lib/format';

const REASONS: Record<string, string> = { earn: 'Pesanan selesai', redeem: 'Dipakai di checkout', refund: 'Dikembalikan (pesanan batal)', return: 'Ditarik (barang diretur)', expire: 'Kedaluwarsa' };

export default function PointsPage() {
  const { user, loading } = useAuth();
  const settings = useLoyaltySettings();
  const balance = usePointBalance(user?.uid);
  const ledger = usePointLedger(user?.uid);

  if (loading) return <p role="status" className="p-4">Memuat…</p>;
  if (!user) return <p className="p-4 text-sm">Silakan <Link href="/login" className="text-accent underline">masuk</Link> untuk melihat poin.</p>;

  return (
    <section className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="font-serif text-2xl text-neutral-900">Poin Saya</h1>
      <div className="rounded-xl bg-neutral-900 p-5 text-white">
        <p className="text-sm text-neutral-300">Saldo poin</p>
        <p className="mt-1 text-3xl font-semibold">{balance === undefined ? '…' : balance.toLocaleString('id-ID')}</p>
        {settings && balance !== undefined && settings.enabled && (
          <p className="mt-1 text-sm text-neutral-300">Senilai {formatRupiah(balance * settings.pointValue)} untuk belanja berikutnya</p>
        )}
      </div>
      {settings && (settings.enabled ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-700">
          <li>Dapat 1 poin setiap {formatRupiah(settings.earnPer)} belanja (tanpa ongkir) saat pesanan selesai.</li>
          <li>1 poin = {formatRupiah(settings.pointValue)}, dipakai di checkout sampai {settings.maxRedeemPercent}% dari harga barang.</li>
          <li>Poin hangus bila tidak ada pesanan atau pemakaian poin selama {settings.expiryMonths} bulan.</li>
        </ul>
      ) : <p className="text-sm text-neutral-700">Program poin sedang tidak aktif. Poin yang sudah ada tetap tersimpan.</p>)}
      <div>
        <h2 className="mb-2 font-semibold text-neutral-900">Riwayat</h2>
        {ledger === undefined && <p role="status" className="text-sm text-neutral-500">Memuat riwayat…</p>}
        {ledger && ledger.length === 0 && <p className="text-sm text-neutral-600">Belum ada riwayat poin.</p>}
        {ledger && ledger.length > 0 && (
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white text-sm">
            {ledger.map((row) => (
              <li key={row.id} className="flex justify-between gap-3 p-3">
                <span>
                  {REASONS[row.reason] ?? row.reason}
                  {row.orderId && <Link href={`/orders/${row.orderId}`} className="block text-xs text-accent underline">{row.orderId}</Link>}
                  {row.createdAt && <span className="block text-xs text-neutral-500">{row.createdAt.toDate().toLocaleDateString('id-ID')}</span>}
                </span>
                <span className={`font-semibold ${row.delta >= 0 ? 'text-emerald-700' : 'text-neutral-900'}`}>{row.delta > 0 ? '+' : ''}{row.delta.toLocaleString('id-ID')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

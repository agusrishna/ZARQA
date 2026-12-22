'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CUSTOMERS_PAGE, useCustomers } from '@/lib/data/customers';
import { SEGMENT_HELP, SEGMENT_LABEL, parseSegment, segmentOf, type Segment } from '@/lib/seller/customerSegments';
import { useRole } from '@/lib/auth/useRole';

const TABS: Array<Segment | null> = [null, 'new', 'loyal', 'dormant'];
const rupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const date = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium' }) : '—');

function CustomersFromUrl() {
  const params = useSearchParams();
  const router = useRouter();
  const segment = parseSegment(params.get('segmen'));
  const [pages, setPages] = useState(1);
  // Fixed per visit so the list does not refetch on every render.
  const [nowMs] = useState(() => Date.now());
  const { customers, more, error } = useCustomers(segment, pages, nowMs);

  function pick(next: Segment | null) {
    setPages(1);
    router.replace(next ? `/seller/customers?segmen=${next}` : '/seller/customers');
  }

  return (
    <section className="mx-auto grid grid-cols-1 max-w-4xl gap-3">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Pelanggan</h1>
        <p className="text-sm text-neutral-600">Ringkasan dari pesanan yang sudah dibayar. Buka pelanggan untuk melihat riwayat pesanannya.</p>
      </div>
      <div role="tablist" aria-label="Segmen pelanggan" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <button key={tab ?? 'all'} type="button" role="tab" aria-selected={segment === tab} onClick={() => pick(tab)}
            title={tab ? SEGMENT_HELP[tab] : 'Urut dari pembayaran terakhir'}
            className={`rounded-full border px-3 py-1 text-sm ${segment === tab ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 bg-white text-neutral-700'}`}>
            {tab ? SEGMENT_LABEL[tab] : 'Semua'}
          </button>
        ))}
      </div>
      {segment && <p className="text-xs text-neutral-500">{SEGMENT_HELP[segment]}.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!customers && !error && <p role="status" className="text-sm text-neutral-500">Memuat pelanggan…</p>}
      {customers && customers.length === 0 && <p className="text-sm text-neutral-600">Belum ada pelanggan di segmen ini.</p>}
      {customers && customers.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs text-neutral-500">
              <tr><th className="p-3">Pelanggan</th><th className="p-3">Segmen</th><th className="p-3">Pesanan</th><th className="p-3">Total belanja</th><th className="p-3">Terakhir bayar</th></tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.uid} className="border-t border-neutral-100">
                  <td className="p-3">
                    <Link href={`/seller/customers/${c.uid}`} className="font-medium text-neutral-900 underline-offset-2 hover:underline">{c.name || 'Tanpa nama'}</Link>
                    <span className="block text-xs text-neutral-500">{[c.city, c.phone].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className="p-3">{SEGMENT_LABEL[segmentOf(c, nowMs)]}</td>
                  <td className="p-3">{c.paidOrders}{c.returns > 0 && <span className="block text-xs text-neutral-500">{c.returns} retur</span>}</td>
                  <td className="p-3">{rupiah(c.totalSpent)}</td>
                  <td className="p-3">{date(c.lastPaidMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && (
        <button type="button" onClick={() => setPages((n) => n + 1)} className="justify-self-center rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium">
          Muat {CUSTOMERS_PAGE} lagi
        </button>
      )}
    </section>
  );
}

export default function SellerCustomersPage() {
  const { loading, hasRole } = useRole();
  if (loading) return <p role="status">Memuat akses…</p>;
  if (!hasRole('customer_support', 'operations')) return <p role="alert">Akses profil pelanggan dibatasi.</p>;
  return <Suspense fallback={<p role="status" className="text-sm text-neutral-500">Memuat pelanggan…</p>}><CustomersFromUrl /></Suspense>;
}

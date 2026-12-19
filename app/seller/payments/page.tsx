'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { reconciliationReason, type PaymentReconciliation } from '@/lib/types/reconciliation';

const pageSize = 50;

type Row = PaymentReconciliation & { id: string };

function formatTime(row: Row) {
  return row.updatedAt
    ? row.updatedAt.toDate().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Waktu belum tercatat';
}

export default function PaymentReconciliationQueue() {
  const { isOwner, loading } = useRole();
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    const q = query(collection(db, 'payment_reconciliation'), orderBy('updatedAt', 'desc'), limit(pageSize));
    getDocs(q)
      .then((snapshot) => {
        if (active) setRows(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as PaymentReconciliation) })));
      })
      .catch(() => {
        if (active) setError('Catatan rekonsiliasi belum dapat dimuat.');
      });
    return () => {
      active = false;
    };
  }, [isOwner, reload]);

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  return (
    <section className="mx-auto grid max-w-3xl gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-neutral-900">Rekonsiliasi pembayaran</h1>
        <button
          type="button"
          onClick={() => {
            setRows(undefined);
            setError('');
            setReload((n) => n + 1);
          }}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-semibold"
        >
          Muat ulang
        </button>
      </div>
      <p className="text-sm text-neutral-600">
        Pembayaran yang perlu diperiksa manual. Cocokkan dengan dashboard Midtrans sebelum mengubah pesanan, mengirim
        barang, atau mengembalikan dana. {pageSize} catatan terbaru ditampilkan.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-600">{error}</p>
      ) : !rows ? (
        <p role="status" className="text-neutral-500">Memuat catatan…</p>
      ) : rows.length === 0 ? (
        <p className="text-neutral-600">Tidak ada pembayaran yang perlu diperiksa.</p>
      ) : (
        <ul aria-label="Catatan rekonsiliasi" className="grid gap-2">
          {rows.map((row) => (
            <li key={row.id} className="grid gap-1 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-neutral-900">{reconciliationReason(row.reason)}</p>
                <span className="text-xs text-neutral-500">{formatTime(row)}</span>
              </div>
              <p className="text-neutral-700">
                Pesanan{' '}
                {row.orderId ? (
                  <Link className="break-all underline" href={`/seller/orders/${encodeURIComponent(row.orderId)}`}>
                    {row.orderId}
                  </Link>
                ) : (
                  <span>tidak diketahui</span>
                )}
                {row.id !== row.orderId && <span className="break-all text-neutral-500"> · transaksi {row.id}</span>}
              </p>
              {(row.providerStatus || row.status || row.checks) && (
                <p className="text-xs text-neutral-500">
                  {row.providerStatus && <>Status Midtrans: {row.providerStatus}. </>}
                  {row.status && <>Status pembayaran pesanan saat dicatat: {row.status}. </>}
                  {row.checks ? <>Dicek {row.checks} kali.</> : null}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

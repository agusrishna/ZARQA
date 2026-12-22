'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useRole } from '@/lib/auth/useRole';
import { ReconciliationDecision } from '@/components/seller/ReconciliationDecision';
import {
  isHeldReconciliation,
  reconciliationReason,
  type PaymentReconciliation,
  type ReconciliationAction,
} from '@/lib/types/reconciliation';

const pageSize = 50;

type Row = PaymentReconciliation & { id: string };

const resolutionLabels: Record<ReconciliationAction, string> = {
  close: 'Ditandai sudah ditangani',
  release: 'Pesanan dibatalkan dan stok dilepas',
};

// Open cases first; each group keeps the newest-first order of the query.
function openFirst(rows: Row[]) {
  return [...rows.filter((row) => !row.resolution), ...rows.filter((row) => row.resolution)];
}

function formatTime(row: Row) {
  return row.updatedAt
    ? row.updatedAt.toDate().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Waktu belum tercatat';
}

export default function PaymentReconciliationQueue() {
  const { hasRole, loading } = useRole();
  const isOwner = hasRole('finance');
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    const q = query(collection(db, 'payment_reconciliation'), orderBy('updatedAt', 'desc'), limit(pageSize));
    getDocs(q)
      .then((snapshot) => {
        if (active) setRows(openFirst(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as PaymentReconciliation) }))));
      })
      .catch(() => {
        if (active) setError('Catatan rekonsiliasi belum dapat dimuat.');
      });
    return () => {
      active = false;
    };
  }, [isOwner, reload]);

  function markResolved(id: string, action: ReconciliationAction, note: string) {
    setRows((current) =>
      current?.map((row) =>
        row.id === id ? { ...row, resolution: { action, note, by: '', at: Date.now() / 1000 } } : row,
      ),
    );
  }

  const open = rows?.filter((row) => !row.resolution).length ?? 0;

  if (loading) return <p className="text-neutral-500">Memuat...</p>;
  if (!isOwner) return <p className="text-neutral-700">Halaman ini khusus Owner.</p>;

  return (
    <section className="mx-auto grid grid-cols-1 max-w-3xl gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-neutral-900 max-lg:sr-only">Rekonsiliasi pembayaran</h1>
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
        barang, atau mengembalikan dana. Refund dan pembatalan transaksi tetap dilakukan di dashboard Midtrans.{' '}
        {pageSize} catatan terbaru ditampilkan.
      </p>
      {rows && rows.length > 0 && (
        <p role="status" className="text-sm font-medium text-neutral-800">
          {open > 0 ? `${open} catatan belum ditangani.` : 'Semua catatan sudah ditangani.'}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-600">{error}</p>
      ) : !rows ? (
        <p role="status" className="text-neutral-500">Memuat catatan…</p>
      ) : rows.length === 0 ? (
        <p className="text-neutral-600">Tidak ada pembayaran yang perlu diperiksa.</p>
      ) : (
        <ul aria-label="Catatan rekonsiliasi" className="grid gap-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className={`grid gap-1 rounded-lg border p-3 text-sm ${
                row.resolution ? 'border-neutral-200 bg-neutral-50' : 'border-amber-200 bg-white'
              }`}
            >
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
              {row.resolution ? (
                <p className="text-xs text-neutral-700">
                  <span className="font-semibold">{resolutionLabels[row.resolution.action] ?? 'Sudah ditangani'}:</span>{' '}
                  <span className="break-words">{row.resolution.note}</span>
                </p>
              ) : (
                <ReconciliationDecision
                  recordId={row.id}
                  held={isHeldReconciliation(row.id, row)}
                  onResolved={(action, note) => markResolved(row.id, action, note)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

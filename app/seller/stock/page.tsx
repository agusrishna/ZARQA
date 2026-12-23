'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { StockTabs } from '@/components/seller/StockTabs';
import { REPORT_ALERTS, saveStockThreshold, useStockAlerts, useStockThreshold } from '@/lib/data/stock';
import { MAX_LOW_STOCK, SALES_DAYS, daysLeft, rankLowStock } from '@/lib/seller/lowStock';

function ThresholdForm({ threshold }: { threshold: number }) {
  const [draft, setDraft] = useState<string>();
  const [state, setState] = useState<{ busy?: boolean; note?: string; error?: string }>({});
  const value = draft ?? String(threshold);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const next = Number(value);
    if (!Number.isInteger(next) || next < 0 || next > MAX_LOW_STOCK) {
      setState({ error: `Isi angka bulat 0–${MAX_LOW_STOCK}.` });
      return;
    }
    setState({ busy: true });
    try {
      await saveStockThreshold(next);
      setDraft(undefined);
      setState({ note: 'Batas disimpan. Laporan diperbarui dalam beberapa saat.' });
    } catch {
      setState({ error: 'Batas belum dapat disimpan. Coba lagi.' });
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <label className="grid gap-1">
        <span className="font-medium text-neutral-900">Batas stok menipis (unit tersedia)</span>
        <input type="number" inputMode="numeric" min={0} max={MAX_LOW_STOCK} step={1} value={value}
          onChange={(event) => setDraft(event.target.value)}
          className="w-28 rounded-md border border-neutral-300 px-2 py-1.5" />
      </label>
      <button type="submit" disabled={state.busy || value === String(threshold)}
        className="rounded-md bg-neutral-900 px-3 py-1.5 text-white disabled:opacity-40">
        {state.busy ? 'Menyimpan…' : 'Simpan'}
      </button>
      {state.note && <p role="status" className="w-full text-xs text-emerald-700">{state.note}</p>}
      {state.error && <p role="alert" className="w-full text-xs text-red-700">{state.error}</p>}
    </form>
  );
}

export default function SellerStockPage() {
  const { hasRole, loading } = useRole();
  const canRead = hasRole('operations', 'warehouse_manager', 'warehouse_staff', 'catalog_manager');
  const canEdit = hasRole('warehouse_manager');
  const threshold = useStockThreshold();
  const { alerts, error } = useStockAlerts(REPORT_ALERTS);

  if (loading) return <p className="text-sm text-neutral-600">Memuat…</p>;
  if (!canRead) return <p className="text-sm text-neutral-700">Laporan stok tersedia untuk tim gudang, operasional, dan katalog.</p>;

  const rows = rankLowStock(alerts ?? []);
  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <StockTabs />
      <div>
        <h1 className="font-serif text-3xl text-neutral-900 max-lg:sr-only">Stok menipis</h1>
        <p className="mt-1 text-sm text-neutral-700">
          Varian produk aktif dengan {threshold ?? '…'} unit tersedia atau kurang. Yang paling laku dalam {SALES_DAYS} hari
          terakhir tampil lebih dulu, supaya restok dimulai dari sana. Tim mendapat notifikasi ketika varian laris mulai menipis.
        </p>
      </div>
      {canEdit && threshold !== undefined && <ThresholdForm threshold={threshold} />}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {alerts && rows.length === 0 && <p className="text-sm text-neutral-600">Tidak ada varian yang menipis.</p>}
      {rows.length > 0 && (
        <table className="w-full rounded-lg border border-neutral-200 bg-white text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-neutral-600">
              <th className="p-2">Produk</th><th className="p-2">Varian</th>
              <th className="p-2 text-right">Tersedia</th>
              <th className="p-2 text-right">Terjual {SALES_DAYS} hari</th>
              <th className="p-2 text-right">Perkiraan habis</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const days = daysLeft(row.available, row.sold);
              return (
                <tr key={`${row.productId}-${row.sku}`} className="border-b border-neutral-100">
                  <td className="p-2">
                    <Link className="underline" href={`/seller/products/${encodeURIComponent(row.productId)}/edit`}>{row.name}</Link>
                  </td>
                  <td className="p-2 text-neutral-700">{row.label}<span className="ml-1 text-xs text-neutral-500">{row.sku}</span></td>
                  <td className={`p-2 text-right tabular-nums ${row.available === 0 ? 'font-semibold text-red-700' : ''}`}>{row.available}</td>
                  <td className="p-2 text-right tabular-nums">{row.sold ?? '—'}</td>
                  <td className="p-2 text-right text-neutral-700">
                    {row.available === 0 ? 'Habis' : days === undefined ? '—' : days === 0 ? 'Hari ini' : `±${days} hari`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {alerts && alerts.length >= REPORT_ALERTS && (
        <p className="text-xs text-neutral-500">Menampilkan {REPORT_ALERTS} produk dengan stok terendah.</p>
      )}
    </section>
  );
}

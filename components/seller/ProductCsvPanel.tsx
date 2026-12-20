'use client';

import { useState } from 'react';
import { applyPlanItem, fetchProductsById, fetchProductsForExport } from '@/lib/data/productCsv';
import {
  EXPORT_MAX_PRODUCTS, IMPORT_MAX_PRODUCTS, IMPORT_MAX_ROWS, parseProductCsv, planImport, productCsvName, productsToCsv,
  type PlanItem,
} from '@/lib/seller/productCsv';

const ACTION_LABEL: Record<PlanItem['action'], string> = {
  create: 'Produk baru', update: 'Diubah', unchanged: 'Tidak berubah', error: 'Tidak bisa disimpan',
};
const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

type Result = { ok: boolean; message: string };

function lineLabel(lines: number[]) {
  return lines.length === 1 ? `Baris ${lines[0]}` : `Baris ${lines[0]}–${lines.at(-1)}`;
}

export function ProductCsvPanel({ onImported }: { onImported: () => void }) {
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState('');
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [rowErrors, setRowErrors] = useState<{ line: number; message: string }[]>([]);
  const [plan, setPlan] = useState<PlanItem[] | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');

  async function exportCsv() {
    setExporting(true);
    setExportNote('');
    try {
      const { products, more } = await fetchProductsForExport();
      const url = URL.createObjectURL(new Blob([productsToCsv(products)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = productCsvName();
      link.click();
      URL.revokeObjectURL(url);
      setExportNote(more ? `Hanya ${EXPORT_MAX_PRODUCTS} produk terbaru yang diekspor.` : `${products.length} produk diekspor.`);
    } catch {
      setExportNote('CSV belum dapat dibuat. Coba lagi.');
    } finally {
      setExporting(false);
    }
  }

  async function readFile(file: File | undefined) {
    setPlan(null);
    setResults({});
    setRowErrors([]);
    setError('');
    if (!file) return;
    setFileName(file.name);
    if (file.size > IMPORT_MAX_BYTES) {
      setError('File lebih dari 2 MB. Pecah menjadi beberapa file.');
      return;
    }
    setReading(true);
    try {
      const parsed = parseProductCsv(await file.text());
      setRowErrors(parsed.errors);
      const ids = parsed.groups.flatMap((g) => (g.productId ? [g.productId] : []));
      setPlan(planImport(parsed.groups, await fetchProductsById(ids)));
    } catch {
      setError('File belum dapat dibaca. Pastikan formatnya CSV dari tombol Ekspor.');
    } finally {
      setReading(false);
    }
  }

  async function apply() {
    if (!plan) return;
    setApplying(true);
    let saved = 0;
    for (const item of plan) {
      if (item.action !== 'create' && item.action !== 'update') continue;
      if (results[item.group.key]?.ok) continue;
      try {
        const id = await applyPlanItem(item);
        saved++;
        setResults((r) => ({ ...r, [item.group.key]: { ok: true, message: item.action === 'create' ? `Tersimpan (${id})` : 'Tersimpan' } }));
      } catch (cause) {
        const message = cause instanceof Error && cause.message ? cause.message : 'Gagal menyimpan.';
        setResults((r) => ({ ...r, [item.group.key]: { ok: false, message } }));
      }
    }
    setApplying(false);
    if (saved) onImported();
  }

  const pending = plan?.filter((p) => (p.action === 'create' || p.action === 'update') && !results[p.group.key]?.ok) ?? [];

  return (
    <section aria-labelledby="product-csv" className="space-y-3 rounded-lg border border-neutral-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="product-csv" className="text-sm font-semibold text-neutral-900">Impor dan ekspor CSV</h2>
        <button type="button" onClick={exportCsv} disabled={exporting} className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm disabled:opacity-40">
          {exporting ? 'Menyiapkan…' : 'Ekspor CSV'}
        </button>
      </div>
      {exportNote && <p role="status" className="text-xs text-neutral-600">{exportNote}</p>}
      <p className="text-xs text-neutral-600">
        Satu baris untuk satu varian. Ekspor dulu, ubah di spreadsheet, lalu impor. Kosongkan product_id untuk produk baru.
        Varian yang tidak ada di file tetap seperti semula; HPP tidak ikut. Maksimal {IMPORT_MAX_ROWS} baris dan {IMPORT_MAX_PRODUCTS} produk.
      </p>
      <label className="block text-sm">
        <span className="sr-only">Pilih file CSV produk</span>
        <input type="file" accept=".csv,text/csv" disabled={reading || applying}
          onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1.5" />
      </label>
      {reading && <p role="status" className="text-sm text-neutral-600">Membaca {fileName}…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {rowErrors.length > 0 && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          <p className="font-medium">{rowErrors.length} baris dilewati:</p>
          <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">
            {rowErrors.map((e, i) => <li key={i}>Baris {e.line}: {e.message}</li>)}
          </ul>
        </div>
      )}

      {plan && (
        <div className="space-y-2">
          <p className="text-sm text-neutral-700">
            Pratinjau {fileName}: {plan.filter((p) => p.action === 'create').length} baru, {plan.filter((p) => p.action === 'update').length} diubah,{' '}
            {plan.filter((p) => p.action === 'unchanged').length} tidak berubah, {plan.filter((p) => p.action === 'error').length} tidak bisa disimpan.
          </p>
          {plan.length > 0 && (
            <div className="max-h-96 overflow-auto rounded-md border border-neutral-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-neutral-50 text-left text-xs text-neutral-500">
                  <tr><th className="p-2">Baris</th><th className="p-2">Produk</th><th className="p-2">Rencana</th><th className="p-2">Hasil</th></tr>
                </thead>
                <tbody>
                  {plan.map((item) => {
                    const result = results[item.group.key];
                    return (
                      <tr key={item.group.key} className="border-t border-neutral-100 align-top">
                        <td className="whitespace-nowrap p-2 text-xs text-neutral-500">{lineLabel(item.group.lines)}</td>
                        <td className="p-2">{item.group.name}</td>
                        <td className="p-2">
                          <span className={item.action === 'error' ? 'text-red-700' : 'text-neutral-900'}>{ACTION_LABEL[item.action]}</span>
                          {(item.message || item.changes.length > 0) && (
                            <span className="block text-xs text-neutral-500">{item.message ?? item.changes.join(', ')}</span>
                          )}
                        </td>
                        <td className={`p-2 text-xs ${result ? (result.ok ? 'text-emerald-700' : 'text-red-700') : 'text-neutral-400'}`}>
                          {result?.message ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" onClick={apply} disabled={applying || pending.length === 0}
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            {applying ? 'Menyimpan…' : pending.length ? `Simpan ${pending.length} produk` : 'Tidak ada yang perlu disimpan'}
          </button>
        </div>
      )}
    </section>
  );
}

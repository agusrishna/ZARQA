'use client';

import { useStockHistory, HISTORY_SHOWN } from '@/lib/data/stock';
import { describeChange, reasonLabel } from '@/lib/seller/stockHistory';

export function StockHistory({ productId }: { productId: string }) {
  const { entries, error } = useStockHistory(productId);
  return (
    <section aria-labelledby="stock-history" className="max-w-xl space-y-2 rounded-lg border border-neutral-200 bg-white p-3">
      <div>
        <h2 id="stock-history" className="text-sm font-semibold text-neutral-900">Riwayat stok</h2>
        <p className="text-xs text-neutral-600">{HISTORY_SHOWN} perubahan terakhir per SKU, dari edit staf, pesanan, dan retur. Disimpan 180 hari.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!entries && !error && <p role="status" className="text-sm text-neutral-500">Memuat riwayat…</p>}
      {entries && entries.length === 0 && <p className="text-sm text-neutral-600">Belum ada perubahan stok yang tercatat.</p>}
      {entries && entries.length > 0 && (
        <ul className="divide-y divide-neutral-100 text-sm">
          {entries.map((e) => (
            <li key={e.id} className="grid gap-0.5 py-2">
              <span className="flex flex-wrap justify-between gap-2">
                <span className="font-medium text-neutral-900">{e.sku} <span className="font-normal text-neutral-500">{[e.size, e.color].filter(Boolean).join(' / ')}</span></span>
                <span className="text-xs text-neutral-500">
                  {e.createdMs ? new Date(e.createdMs).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' }) : ''}
                </span>
              </span>
              <span className="text-neutral-700">{reasonLabel(e.reason)}{e.actorUid ? ` · staf ${e.actorUid.slice(0, 6)}` : ''}</span>
              <span className="text-xs text-neutral-500">{describeChange(e)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

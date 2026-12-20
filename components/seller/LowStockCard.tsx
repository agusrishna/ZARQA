'use client';

import Link from 'next/link';
import { useStockAlerts, useStockThreshold } from '@/lib/data/stock';

export function LowStockCard() {
  const { alerts, error } = useStockAlerts();
  const threshold = useStockThreshold();
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!alerts || alerts.length === 0) return null;
  return (
    <section aria-labelledby="low-stock" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="low-stock" className="text-sm font-semibold text-amber-900">Stok menipis</h2>
        <Link href="/seller/stock" className="text-xs font-medium text-amber-900 underline">Lihat laporan</Link>
      </div>
      <p className="text-xs text-amber-900">Produk aktif dengan varian tersedia {threshold ?? '…'} unit atau kurang.</p>
      <ul className="divide-y divide-amber-200 text-sm">
        {alerts.map((a) => (
          <li key={a.productId}>
            <Link href={`/seller/products/${a.productId}/edit`} className="flex flex-wrap justify-between gap-2 py-2 hover:underline">
              <span className="font-medium text-neutral-900">{a.name || a.productId}</span>
              <span className="text-xs text-neutral-700">
                {a.variants.slice(0, 3).map((v) => `${v.sku}: ${v.available}`).join(' · ')}{a.variants.length > 3 ? ` · +${a.variants.length - 3}` : ''}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

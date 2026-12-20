'use client';

import { formatRupiah } from '@/lib/format';
import { lowestMarginPercent, type MarginLoss, type ProductMargin } from '@/lib/seller/voucherMargin';

// Shown under the voucher form when the voucher could sell below cost price.
export function VoucherMarginCheck({ products, losses, missingCost, error, acknowledged, onAcknowledge }: {
  products?: ProductMargin[];
  losses: MarginLoss[];
  missingCost: string[];
  error?: string;
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
}) {
  if (error) return <p role="status" className="col-span-2 text-xs text-amber-800">{error}</p>;
  if (!products) return <p role="status" className="col-span-2 text-xs text-neutral-500">Memeriksa margin produk…</p>;
  const lowest = lowestMarginPercent(products);
  return (
    <div className="col-span-2 space-y-2 text-sm">
      {losses.length === 0 ? (
        <p className="text-xs text-emerald-800">Aman: voucher ini tidak membuat produk terjual di bawah HPP{lowest !== null ? ` (margin terendah ${lowest.toLocaleString('id-ID')}%)` : ''}.</p>
      ) : (
        <div role="alert" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
          <p className="font-medium text-amber-900">Voucher ini bisa membuat {losses.length} produk terjual di bawah HPP.</p>
          <ul className="space-y-1 text-xs text-amber-900">
            {losses.slice(0, 5).map((l) => (
              <li key={l.id}>{l.name}: {l.units} unit ({formatRupiah(l.subtotal)}) dipotong {formatRupiah(l.discount)}, margin {formatRupiah(l.margin)}, rugi {formatRupiah(l.loss)}</li>
            ))}
            {losses.length > 5 && <li>dan {losses.length - 5} produk lain.</li>}
          </ul>
          <p className="text-xs text-amber-900">Naikkan minimal belanja, turunkan potongan, atau isi maksimal diskon.</p>
          <label className="flex items-start gap-2 text-xs text-amber-900">
            <input type="checkbox" className="mt-0.5" checked={acknowledged} onChange={(e) => onAcknowledge(e.target.checked)} />
            Saya mengerti dan tetap ingin membuat voucher ini.
          </label>
        </div>
      )}
      {missingCost.length > 0 && <p className="text-xs text-neutral-600">{missingCost.length} produk belum punya HPP dan tidak ikut diperiksa.</p>}
    </div>
  );
}

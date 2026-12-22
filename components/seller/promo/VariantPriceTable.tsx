'use client';

import { X } from 'lucide-react';
import { NumberInput } from '@/components/seller/product/FormUi';
import { Thumb } from '@/components/seller/SellerUi';
import { formatRupiah } from '@/lib/format';
import type { PromoRow } from '@/lib/seller/variantPromo';
import type { Product } from '@/lib/types/product';

const box = 'min-h-10 w-full min-w-0 rounded border border-neutral-300 bg-white px-2 text-right text-base text-neutral-900 disabled:bg-neutral-100 read-only:bg-neutral-100 read-only:text-neutral-400';

/** One product's variants, each with a switch, a promo price and, for a flash sale, its own quota. */
export function VariantPriceTable({ product, rows, quota, hpp = 0, priceLabel = 'Harga promo', onChange, onRemove }: {
  product: Product; rows: PromoRow[]; quota: boolean; hpp?: number; priceLabel?: string; onChange: (rows: PromoRow[]) => void; onRemove?: () => void;
}) {
  const edit = (sku: string, patch: Partial<PromoRow>) => onChange(rows.map((row) => (row.sku === sku ? { ...row, ...patch } : row)));
  const on = rows.filter((row) => row.on).length;
  const grid = quota ? 'grid-cols-[auto_1fr_6.5rem_4rem]' : 'grid-cols-[auto_1fr_7.5rem]';
  return (
    <section aria-label={product.name} className="rounded-xl bg-white">
      <div className="flex items-center gap-3 border-b border-neutral-100 p-3">
        <Thumb src={product.images?.[0]} size={44} />
        <div className="min-w-0 flex-1"><p className="line-clamp-1 text-[15px] text-neutral-900">{product.name}</p><p className="text-xs text-neutral-600">{on} dari {rows.length} varian ikut</p></div>
        {onRemove && <button type="button" onClick={onRemove} aria-label={`Keluarkan ${product.name}`} className="flex size-10 items-center justify-center text-neutral-600"><X size={18} aria-hidden="true" /></button>}
      </div>
      <div className={`grid ${grid} gap-x-2 px-3 pt-2 text-xs text-neutral-600`} aria-hidden="true"><span className="w-5" /><span>Varian</span><span className="text-right">{priceLabel}</span>{quota && <span className="text-right">Kuota</span>}</div>
      <ul>
        {rows.map((row) => {
          const cut = row.on && row.price > 0 && row.price < row.regular ? Math.round((1 - row.price / row.regular) * 100) : 0;
          return (
            <li key={row.sku} className={`grid ${grid} items-center gap-x-2 gap-y-1 border-b border-neutral-100 px-3 py-2 last:border-b-0`}>
              <input type="checkbox" checked={row.on} aria-label={`Ikutkan ${row.label}`} onChange={(e) => edit(row.sku, { on: e.target.checked })} className="size-5 accent-[var(--accent)]" />
              <span className={`min-w-0 text-sm ${row.on ? 'text-neutral-900' : 'text-neutral-500'}`}><span className="block truncate">{row.label}</span>
                <span className="block text-xs text-neutral-600">{formatRupiah(row.regular)} · stok {row.stock}{row.sold > 0 && ` · terpakai ${row.sold}`}</span></span>
              <NumberInput money value={row.on ? row.price : NaN} readOnly={!row.on} aria-label={`${priceLabel} ${row.label}`} placeholder={row.on ? 'Rp' : '–'} onChange={(price) => edit(row.sku, { price })} className={box} />
              {quota && <NumberInput value={row.on ? row.quota : NaN} readOnly={!row.on} aria-label={`Kuota ${row.label}`} placeholder={row.on ? '0' : '–'} onChange={(next) => edit(row.sku, { quota: next })} className={box} />}
              {row.on && (cut > 0 || row.price >= row.regular) && (
                <p className="col-span-full pl-7 text-right text-xs">
                  {row.price >= row.regular ? <span className="text-red-700">Harus di bawah {formatRupiah(row.regular)}</span> : <span className="text-accent">Diskon {cut}%</span>}
                  {quota && row.quota > row.stock && <span className="text-amber-800"> · kuota melebihi stok</span>}
                  {hpp > 0 && row.price > 0 && row.price < hpp && <span className="text-amber-800"> · di bawah HPP, rugi {formatRupiah(hpp - row.price)}</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

'use client';

import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Thumb } from '@/components/seller/SellerUi';
import { formatRupiah } from '@/lib/format';
import type { Product } from '@/lib/types/product';

/** Searchable list of active products. `blocked` says why a product cannot be picked. */
export function ProductPicker({ products, picked, onToggle, max, blocked }: {
  products: Product[]; picked: string[]; onToggle: (product: Product) => void; max: number; blocked?: (product: Product) => string | null;
}) {
  const [search, setSearch] = useState('');
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = products.filter((p) => words.every((word) => p.name.toLowerCase().includes(word) || p.variants.some((v) => v.sku.toLowerCase().includes(word)))).slice(0, 40);
  return (
    <div className="grid gap-2">
      <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari produk" placeholder="Cari nama produk atau SKU"
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
        className="min-h-11 rounded-lg border border-neutral-300 bg-white px-3 text-base" />
      <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-lg border border-neutral-200 bg-white">
        {shown.length === 0 && <li className="p-4 text-center text-sm text-neutral-600">Produk tidak ditemukan.</li>}
        {shown.map((product) => {
          const on = picked.includes(product.id);
          const why = on ? null : blocked?.(product) ?? null;
          return (
            <li key={product.id}>
              <button type="button" aria-pressed={on} disabled={!!why || (!on && picked.length >= max)} onClick={() => onToggle(product)}
                className="flex w-full items-center gap-3 p-2.5 text-left disabled:opacity-50">
                <Thumb src={product.images?.[0]} size={44} />
                <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-1 text-neutral-900">{product.name}</span>
                  <span className="text-xs text-neutral-600">{why ?? `${formatRupiah(product.price)} · ${product.variants.length} varian`}</span></span>
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full border ${on ? 'border-accent bg-accent text-white' : 'border-neutral-300 text-neutral-600'}`} aria-hidden="true">{on ? <Check size={16} /> : <Plus size={16} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Which variants of one product take part. undefined means all of them. */
export function VariantChips({ product, skus, onChange }: { product: Product; skus?: string[]; onChange: (skus?: string[]) => void }) {
  const all = product.variants.map((v) => v.sku);
  const toggle = (sku: string) => {
    const next = skus === undefined ? [sku] : skus.includes(sku) ? skus.filter((s) => s !== sku) : [...skus, sku];
    onChange(next.length === 0 || next.length === all.length ? undefined : all.filter((s) => next.includes(s)));
  };
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm ${on ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-neutral-300 bg-white text-neutral-700'}`;
  return (
    <div role="group" aria-label={`Varian ${product.name}`} className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!skus} onClick={() => onChange(undefined)} className={chip(!skus)}>Semua varian</button>
      {product.variants.length > 1 && product.variants.map((v) => (
        <button key={v.sku} type="button" aria-pressed={!!skus?.includes(v.sku)} onClick={() => toggle(v.sku)} className={chip(!!skus?.includes(v.sku))}>{[v.color, v.size].filter(Boolean).join(' ')}</button>
      ))}
    </div>
  );
}

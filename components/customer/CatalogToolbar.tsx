'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, ListFilter } from 'lucide-react';
import { cn } from '@/lib/cn';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { CatalogFilterPanel, type CatalogFilterProps } from '@/components/customer/CatalogFilterPanel';
import { activeFilterCount } from '@/lib/product/filters';
import type { SearchSort } from '@/lib/product/search';

const TABS: Array<{ id: SearchSort; label: string }> = [
  { id: 'relevance', label: 'Terkait' }, { id: 'newest', label: 'Terbaru' }, { id: 'bestselling', label: 'Terlaris' }, { id: 'rating', label: 'Rating' },
];

/** Sort tabs with a two-way price tab, and filters in a sheet. */
export function CatalogToolbar({ sort, onSort, showRelevance, count, ...filterProps }: CatalogFilterProps & {
  sort: SearchSort; onSort: (sort: SearchSort) => void; showRelevance: boolean; count: number;
}) {
  const [open, setOpen] = useState(false);
  const active = activeFilterCount(filterProps.filters);
  const byPrice = sort === 'price_asc' || sort === 'price_desc';
  const PriceIcon = sort === 'price_asc' ? ArrowUp : sort === 'price_desc' ? ArrowDown : ChevronsUpDown;
  const tab = (on: boolean) => cn('flex flex-1 items-center justify-center gap-0.5 whitespace-nowrap border-b-2 px-1 py-3 text-sm', on ? 'border-accent font-semibold text-accent' : 'border-transparent text-neutral-700');

  return (
    <div className="flex items-stretch border-b border-neutral-200 bg-white">
      <div role="group" aria-label="Urutkan produk" className="flex min-w-0 flex-1">
        {TABS.filter((t) => t.id !== 'relevance' || showRelevance).map((t) => (
          <button key={t.id} type="button" aria-pressed={sort === t.id} onClick={() => onSort(t.id)} className={tab(sort === t.id)}>{t.label}</button>
        ))}
        <button type="button" aria-pressed={byPrice} onClick={() => onSort(sort === 'price_asc' ? 'price_desc' : 'price_asc')} className={tab(byPrice)}
          aria-label={sort === 'price_asc' ? 'Harga, terendah dulu' : sort === 'price_desc' ? 'Harga, tertinggi dulu' : 'Harga'}>Harga<PriceIcon size={14} aria-hidden="true" /></button>
      </div>
      <BottomSheet open={open} onOpenChange={setOpen} title="Filter produk"
        trigger={<button type="button" className="flex items-center gap-1 border-l border-neutral-200 px-3 text-sm text-neutral-700"><ListFilter size={16} aria-hidden="true" />Filter{active > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-white">{active}</span>}</button>}
        footer={<button type="button" onClick={() => setOpen(false)} className="w-full rounded-md bg-accent py-3 text-sm font-semibold text-white">Lihat {count} produk</button>}>
        <CatalogFilterPanel {...filterProps} />
      </BottomSheet>
    </div>
  );
}

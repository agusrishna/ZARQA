'use client';

import { useState, type FormEvent } from 'react';
import { formatRupiah } from '@/lib/format';
import {
  NO_FILTERS, activeFilterCount, toggleValue, type CatalogFilters, type FacetOption,
} from '@/lib/product/filters';

interface Props {
  filters: CatalogFilters;
  sizes: FacetOption[];
  colors: FacetOption[];
  priceRange: { low: number; high: number } | null;
  onChange: (next: CatalogFilters) => void;
}

function Chips({ legend, options, selected, onToggle }: {
  legend: string; options: FacetOption[]; selected: string[]; onToggle: (value: string) => void;
}) {
  if (!options.length) return null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-xs font-semibold text-neutral-700">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <label key={option.value}
              className={`cursor-pointer rounded-full border px-3 py-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-neutral-900 ${on ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 bg-white text-neutral-800'}`}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onToggle(option.value)} />
              {option.value} <span className={on ? 'text-neutral-300' : 'text-neutral-400'}>({option.count})</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// Keyed by the applied range, so the inputs follow the URL without the panel closing.
function PriceForm({ filters, priceRange, onChange }: Pick<Props, 'filters' | 'priceRange' | 'onChange'>) {
  const [min, setMin] = useState(filters.min?.toString() ?? '');
  const [max, setMax] = useState(filters.max?.toString() ?? '');

  function applyPrice(e: FormEvent) {
    e.preventDefault();
    const parse = (value: string) => (value.trim() === '' ? null : Math.max(0, Math.floor(Number(value)) || 0));
    let low = parse(min);
    let high = parse(max);
    if (low !== null && high !== null && low > high) [low, high] = [high, low];
    onChange({ ...filters, min: low, max: high });
  }

  return (
    <form onSubmit={applyPrice} className="grid gap-2">
      <p className="text-xs font-semibold text-neutral-700">
        Harga{priceRange && <span className="font-normal text-neutral-500"> ({formatRupiah(priceRange.low)} – {formatRupiah(priceRange.high)})</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="number" inputMode="numeric" min={0} step={1000} value={min} onChange={(e) => setMin(e.target.value)}
          aria-label="Harga minimum" placeholder="Minimum" className="w-32 rounded-md border border-neutral-300 px-2 py-1 text-sm" />
        <span aria-hidden="true">–</span>
        <input type="number" inputMode="numeric" min={0} step={1000} value={max} onChange={(e) => setMax(e.target.value)}
          aria-label="Harga maksimum" placeholder="Maksimum" className="w-32 rounded-md border border-neutral-300 px-2 py-1 text-sm" />
        <button type="submit" className="rounded-md border border-neutral-900 px-3 py-1 text-sm font-medium">Terapkan</button>
      </div>
    </form>
  );
}

export function CatalogFilterPanel({ filters, sizes, colors, priceRange, onChange }: Props) {
  const active = activeFilterCount(filters);
  return (
    <details className="mx-4 mt-3 rounded-lg border border-neutral-200 bg-white">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-neutral-900">
        Filter{active > 0 && <span className="ml-1 rounded-full bg-neutral-900 px-2 text-xs text-white">{active}</span>}
      </summary>
      <div className="grid gap-4 border-t border-neutral-200 p-3">
        <Chips legend="Ukuran" options={sizes} selected={filters.sizes}
          onToggle={(value) => onChange({ ...filters, sizes: toggleValue(filters.sizes, value) })} />
        <Chips legend="Warna" options={colors} selected={filters.colors}
          onToggle={(value) => onChange({ ...filters, colors: toggleValue(filters.colors, value) })} />
        <PriceForm key={`${filters.min}-${filters.max}`} filters={filters} priceRange={priceRange} onChange={onChange} />
        <label className="flex items-center gap-2 text-sm text-neutral-800">
          <input type="checkbox" checked={filters.inStock} onChange={(e) => onChange({ ...filters, inStock: e.target.checked })} />
          Hanya yang tersedia
        </label>
        {active > 0 && (
          <button type="button" onClick={() => onChange(NO_FILTERS)}
            className="justify-self-start text-sm text-neutral-600 underline">
            Hapus semua filter
          </button>
        )}
      </div>
    </details>
  );
}

'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { searchAreas, type AreaOption } from '@/lib/functions/callable';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

export interface SelectedArea {
  district_id: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
}

type Status = 'idle' | 'loading' | 'done' | 'error';

const SEARCH_DELAY_MS = 450;

// Matches the server rule: 3+ characters, or 5+ digits for a postal code.
function searchable(text: string) {
  const compact = text.replace(/\s+/g, '');
  return /^\d+$/.test(compact) ? compact.length >= 5 : text.trim().length >= 3;
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return message && !/internal/i.test(message) ? message : 'Pencarian wilayah gagal. Coba lagi.';
}

export function AreaPicker({
  value,
  onSelect,
  invalid,
}: {
  value: SelectedArea;
  onSelect: (area: SelectedArea) => void;
  invalid?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [areas, setAreas] = useState<AreaOption[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(!value.district_id);
  const latest = useRef(0);
  const listId = useId();
  const inputId = useId();

  useEffect(() => {
    if (!changing || !searchable(query)) return;
    const request = ++latest.current;
    // Wait until typing pauses: each live search uses provider quota.
    const timer = setTimeout(async () => {
      setStatus('loading');
      try {
        const found = await searchAreas(query.trim());
        if (request !== latest.current) return;
        setAreas(found);
        setStatus('done');
      } catch (err) {
        if (request !== latest.current) return;
        setError(errorMessage(err));
        setStatus('error');
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, changing]);

  function handleQuery(text: string) {
    setQuery(text);
    if (!searchable(text)) {
      latest.current++;
      setAreas([]);
      setStatus('idle');
    }
  }

  function choose(area: AreaOption) {
    onSelect({
      district_id: area.id,
      province: area.province,
      city: area.city,
      district: area.district,
      postalCode: area.postal_code,
    });
    setChanging(false);
    setQuery('');
    setAreas([]);
    setStatus('idle');
  }

  if (!changing && value.district_id) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-neutral-300 p-2.5 text-sm">
        <MapPin size={16} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
        <p className="flex-1 text-neutral-900">
          {[value.district, value.city, value.province].filter(Boolean).join(', ') || 'Wilayah terpilih'}
          {value.postalCode && <span className="text-neutral-500"> · {value.postalCode}</span>}
        </p>
        <Button type="button" size="sm" variant="secondary" onClick={() => setChanging(true)}>
          Ganti
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <label htmlFor={inputId} className="sr-only">Cari kecamatan, kota, atau kode pos</label>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-2.5 top-3 text-neutral-400" aria-hidden />
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={status === 'done' && areas.length > 0}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          placeholder="Cari kecamatan, kota, atau kode pos"
          value={query}
          onChange={(e) => handleQuery(e.target.value)}
          className={invalid ? 'pl-8 ring-1 ring-red-500' : 'pl-8'}
        />
        {status === 'loading' && <Spinner className="absolute right-2.5 top-3" />}
      </div>
      <div aria-live="polite">
        {status === 'idle' && query.trim() !== '' && !searchable(query) && (
          <p className="text-xs text-neutral-500">Ketik minimal 3 huruf, atau 5 angka kode pos.</p>
        )}
        {status === 'error' && <p role="alert" className="text-xs text-red-600">{error}</p>}
        {status === 'done' && areas.length === 0 && (
          <p className="text-xs text-neutral-500">Wilayah tidak ditemukan. Coba nama kecamatan atau kode pos lain.</p>
        )}
      </div>
      {status === 'done' && areas.length > 0 && (
        <ul id={listId} role="listbox" className="max-h-56 overflow-y-auto rounded-md border border-neutral-200">
          {areas.map((area) => (
            <li key={area.id} role="option" aria-selected={area.id === value.district_id}>
              <button
                type="button"
                onClick={() => choose(area)}
                className="w-full border-b border-neutral-100 px-3 py-2.5 text-left text-sm text-neutral-900 last:border-0 hover:bg-neutral-50 focus:bg-neutral-50 focus:outline-none"
              >
                {area.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.district_id && (
        <button type="button" onClick={() => setChanging(false)} className="text-xs text-neutral-600 underline">
          Batal ganti wilayah
        </button>
      )}
    </div>
  );
}

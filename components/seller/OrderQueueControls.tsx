'use client';

import { useEffect, useState } from 'react';
import {
  MAX_VIEW_NAME,
  PAYMENT_FILTERS,
  SAVED_VIEWS_KEY,
  SHIPPING_FILTERS,
  parseSavedViews,
  removeView,
  sameOrderQueue,
  saveView,
  type OrderQueueFilter,
  type PaymentFilter,
  type SavedOrderView,
  type ShippingFilter,
} from '@/lib/seller/orderFilters';

function readViews() {
  try {
    return parseSavedViews(window.localStorage.getItem(SAVED_VIEWS_KEY));
  } catch {
    return [];
  }
}

// Payment and shipping filters plus views saved in this browser.
export function OrderQueueControls({
  filter,
  onChange,
  disabled,
}: {
  filter: OrderQueueFilter;
  onChange: (next: OrderQueueFilter) => void;
  disabled: boolean;
}) {
  const [views, setViews] = useState<SavedOrderView[]>([]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    // localStorage exists only in the browser, after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViews(readViews());
  }, []);

  function store(next: SavedOrderView[]) {
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next));
    } catch {
      setMessage('Tampilan tidak dapat disimpan di browser ini.');
      return false;
    }
    setViews(next);
    return true;
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (store(saveView(views, name, filter))) {
        setMessage(`Tampilan "${name.trim().slice(0, MAX_VIEW_NAME)}" disimpan.`);
        setName('');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Tampilan tidak dapat disimpan.');
    }
  }

  return (
    <div className="grid gap-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm text-neutral-700">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          Pembayaran
          <select
            value={filter.payment}
            onChange={(event) => onChange({ ...filter, payment: event.target.value as PaymentFilter })}
            disabled={disabled}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900"
          >
            {PAYMENT_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Pengiriman
          <select
            value={filter.shipping}
            onChange={(event) => onChange({ ...filter, shipping: event.target.value as ShippingFilter })}
            disabled={disabled}
            className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900"
          >
            {SHIPPING_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">
            Simpan sebagai tampilan
            <input
              value={name}
              onChange={(event) => { setName(event.target.value); setMessage(''); }}
              maxLength={MAX_VIEW_NAME}
              placeholder="Nama tampilan"
              className="w-44 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-neutral-900"
            />
          </label>
          <button type="submit" disabled={disabled} className="rounded-md border border-neutral-300 px-3 py-1.5 font-medium disabled:opacity-40">
            Simpan
          </button>
        </form>
      </div>
      {views.length > 0 && (
        <ul aria-label="Tampilan tersimpan" className="flex flex-wrap gap-2">
          {views.map((view) => {
            const active = sameOrderQueue(view, filter);
            return (
              <li key={view.name} className="flex items-center rounded-full border border-neutral-300 text-xs">
                <button
                  type="button"
                  aria-pressed={active}
                  disabled={disabled}
                  onClick={() => onChange({ payment: view.payment, shipping: view.shipping })}
                  className={`rounded-l-full px-3 py-1 ${active ? 'bg-neutral-900 text-white' : 'text-neutral-800'}`}
                >
                  {view.name}
                </button>
                <button
                  type="button"
                  aria-label={`Hapus tampilan ${view.name}`}
                  onClick={() => { if (store(removeView(views, view.name))) setMessage(''); }}
                  className="rounded-r-full px-2 py-1 text-neutral-500 hover:text-red-700"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {message && <p role="status" className="text-xs text-neutral-600">{message}</p>}
    </div>
  );
}

'use client';

import { durationText } from '@/lib/shipping/durationText';
import type { CourierOption } from '@/lib/functions/callable';
import { formatRupiah } from '@/lib/format';
import { SERVICE_GROUPS, groupOf } from '@/lib/shipping/services';

export function CourierSelector({
  couriers,
  loading,
  selected,
  onSelect,
  onCheck,
  canCheck,
  disabled,
  showCod,
}: {
  couriers: CourierOption[];
  loading: boolean;
  selected: CourierOption | null;
  onSelect: (c: CourierOption) => void;
  onCheck: () => void;
  canCheck: boolean;
  disabled?: boolean;
  /** Mark the services that collect cash on delivery. */
  showCod?: boolean;
}) {
  if (couriers.length === 0) {
    return (
      <button
        onClick={onCheck}
        disabled={!canCheck || loading}
        className="w-full rounded-md border border-neutral-300 py-2.5 text-sm font-medium text-neutral-700 disabled:opacity-40"
      >
        {loading ? 'Mengecek ongkir...' : 'Cek Ongkir'}
      </button>
    );
  }

  // Fastest group first, like the owner's list; unknown services come last.
  const sections = [...SERVICE_GROUPS.map((group) => group.title), 'Lainnya']
    .map((title) => ({ title, options: couriers.filter((c) => (groupOf(c.courier_code, c.courier_service_code)?.title ?? 'Lainnya') === title) }))
    .filter((section) => section.options.length > 0);

  return (
    <div className="space-y-2">
      {sections.map(({ title, options }) => <div key={title} className="space-y-2">
      {sections.length > 1 && <h3 className="pt-1 text-xs font-medium text-neutral-600">{title}</h3>}
      {options.map((c) => (
        <label
          key={`${c.courier_code}-${c.courier_service_code}`}
          className={`flex cursor-pointer items-center justify-between rounded-md border p-2.5 text-sm ${
            selected?.courier_code === c.courier_code && selected?.courier_service_code === c.courier_service_code
              ? 'border-neutral-900'
              : 'border-neutral-200'
          }`}
        >
          <span>
            <input
              type="radio"
              name="courier"
              className="mr-2"
              checked={selected?.courier_code === c.courier_code && selected?.courier_service_code === c.courier_service_code}
              disabled={disabled}
              onChange={() => onSelect(c)}
            />
            {c.courier_name} · {c.courier_service_name} ({durationText(c.duration)})
            {showCod && c.available_for_cash_on_delivery && <span className="ml-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent">COD</span>}
          </span>
          <span className="font-medium">{formatRupiah(c.price)}</span>
        </label>
      ))}
      </div>)}
    </div>
  );
}

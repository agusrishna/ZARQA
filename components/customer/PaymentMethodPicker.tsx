'use client';

import { PAYMENT_CHANNELS, PAYMENT_GROUPS, type PaymentChannelGroup } from '@/lib/payment/channels';

/** Shopee-style payment method list, grouped by kind. */
export function PaymentMethodPicker({
  selected,
  onSelect,
  disabled,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const groups = Object.keys(PAYMENT_GROUPS) as PaymentChannelGroup[];
  return (
    <div className="space-y-3" role="radiogroup" aria-label="Metode pembayaran">
      {groups.map(group => (
        <div key={group} className="space-y-1.5">
          <p className="text-xs font-medium text-neutral-500">{PAYMENT_GROUPS[group]}</p>
          {PAYMENT_CHANNELS.filter(channel => channel.group === group).map(channel => (
            <label
              key={channel.id}
              className={`flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm ${
                selected === channel.id ? 'border-neutral-900' : 'border-neutral-200'
              }`}
            >
              <input
                type="radio"
                name="payment-channel"
                checked={selected === channel.id}
                disabled={disabled}
                onChange={() => onSelect(channel.id)}
              />
              {channel.label}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

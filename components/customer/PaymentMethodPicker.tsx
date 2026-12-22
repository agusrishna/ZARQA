'use client';

import { COD_CHANNEL, PAYMENT_CHANNELS, PAYMENT_GROUPS, type PaymentChannelGroup } from '@/lib/payment/channels';

/** Shopee-style payment method list, grouped by kind. */
export function PaymentMethodPicker({
  selected,
  onSelect,
  disabled,
  cod,
}: {
  selected: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
  /** Present when the shop offers COD; blocked says why this order cannot use it. */
  cod?: { blocked: string | null; note: string };
}) {
  const groups = Object.keys(PAYMENT_GROUPS) as PaymentChannelGroup[];
  return (
    <div className="space-y-3" role="radiogroup" aria-label="Metode pembayaran">
      {cod && (
        <label className={`flex items-start gap-2 rounded-md border p-2.5 text-sm ${
          cod.blocked ? 'cursor-not-allowed border-neutral-200 text-neutral-500' : `cursor-pointer ${selected === COD_CHANNEL.id ? 'border-neutral-900' : 'border-neutral-200'}`
        }`}>
          <input type="radio" name="payment-channel" className="mt-0.5" checked={selected === COD_CHANNEL.id}
            disabled={disabled || !!cod.blocked} onChange={() => onSelect(COD_CHANNEL.id)} />
          <span>{COD_CHANNEL.label}
            <span className="block text-xs text-neutral-600">{cod.blocked ?? cod.note}</span></span>
        </label>
      )}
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

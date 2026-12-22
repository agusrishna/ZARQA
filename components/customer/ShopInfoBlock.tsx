'use client';

import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { useChatSettings } from '@/lib/data/chatSettings';
import { hoursLabel } from '@/lib/chat/settings';

// Single-shop storefront, so there is one shop to show, with its real opening hours.
export function ShopInfoBlock() {
  const { settings } = useChatSettings();
  const [now] = useState(() => Date.now());
  return (
    <div className="flex items-center gap-3 border-y border-neutral-200 px-4 py-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-sm font-bold text-white">
        Z
      </div>
      <div className="flex-1">
        <p className="flex items-center gap-1 text-sm font-semibold text-neutral-900">
          Toko Resmi ZARQA
          <BadgeCheck size={14} className="text-neutral-900" />
        </p>
        <p className="text-xs min-h-4 text-neutral-600">{settings !== undefined && hoursLabel(settings, now)}</p>
      </div>
    </div>
  );
}

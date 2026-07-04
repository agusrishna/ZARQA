import { BadgeCheck } from 'lucide-react';

// Single-shop storefront — not a multi-vendor marketplace, so this is a
// static presentational block, not a real seller entity.
export function ShopInfoBlock() {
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
        <p className="text-xs text-neutral-500">Online</p>
      </div>
    </div>
  );
}

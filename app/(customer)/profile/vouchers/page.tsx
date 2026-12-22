'use client';

import { Ticket } from 'lucide-react';
import { useActiveVouchers } from '@/lib/data/vouchers';
import { formatRupiah } from '@/lib/format';
import { scopeLabel } from '@/lib/vouchers/scope';

export default function CustomerVouchersPage() {
  const { vouchers, loading } = useActiveVouchers();

  return (
    <div className="p-4">
      <h1 className="mb-3 text-lg font-semibold text-neutral-900">Voucher Saya</h1>
      {!loading && vouchers.length === 0 && (
        <p className="py-6 text-center text-sm text-neutral-500">Belum ada voucher tersedia.</p>
      )}
      <div className="space-y-2">
        {vouchers.map((voucher) => (
          <div key={voucher.code} className="flex items-center gap-3 rounded-lg border border-dashed border-neutral-300 p-3">
            <Ticket size={24} className="text-accent" />
            <div>
              <p className="text-sm font-bold text-neutral-900">{voucher.code}</p>
              {scopeLabel(voucher) && <p className="text-xs text-neutral-700">{scopeLabel(voucher)}</p>}
              <p className="text-xs text-neutral-500">
                {voucher.kind === 'shipping' && voucher.discountType === 'percentage' && voucher.discountValue === 100 && !voucher.maxDiscount
                  ? 'Gratis ongkir'
                  : `${voucher.kind === 'shipping' ? 'Potongan ongkir' : 'Diskon'} ${voucher.discountType === 'percentage' ? `${voucher.discountValue}%` : formatRupiah(voucher.discountValue)}`}
                {' · '}Min. belanja {formatRupiah(voucher.minSpend)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

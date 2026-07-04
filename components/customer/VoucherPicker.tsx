'use client';

import { Ticket } from 'lucide-react';
import { useActiveVouchers, calcVoucherDiscount } from '@/lib/data/vouchers';
import { BottomSheet } from '@/components/ui/BottomSheet';
import type { Voucher } from '@/lib/types/voucher';
import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/cn';

export function VoucherPicker({
  subtotal,
  selected,
  onSelect,
  open,
  onOpenChange,
}: {
  subtotal: number;
  selected: Voucher | null;
  onSelect: (voucher: Voucher | null) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { vouchers } = useActiveVouchers();

  return (
    <>
      <button
        onClick={() => onOpenChange(true)}
        className="flex w-full items-center justify-between rounded-lg border border-neutral-200 p-3 text-sm"
      >
        <span className="flex items-center gap-2 text-neutral-700">
          <Ticket size={16} />
          {selected ? `Voucher ${selected.code} diterapkan` : 'Pilih Voucher'}
        </span>
        {selected && <span className="font-semibold text-accent">-{formatRupiah(calcVoucherDiscount(selected, subtotal))}</span>}
      </button>

      <BottomSheet open={open} onOpenChange={onOpenChange} title="Pilih Voucher">
        <div className="space-y-2">
          {vouchers.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">Belum ada voucher tersedia.</p>}
          {vouchers.map((voucher) => {
            const eligible = subtotal >= voucher.minSpend;
            const discount = calcVoucherDiscount(voucher, subtotal);
            return (
              <button
                key={voucher.code}
                disabled={!eligible}
                onClick={() => {
                  onSelect(voucher);
                  onOpenChange(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm',
                  eligible ? 'border-neutral-300' : 'cursor-not-allowed border-neutral-100 opacity-50',
                  selected?.code === voucher.code && 'border-neutral-900'
                )}
              >
                <div>
                  <p className="font-semibold text-neutral-900">{voucher.code}</p>
                  <p className="text-xs text-neutral-500">
                    {eligible
                      ? `Hemat ${formatRupiah(discount)}`
                      : `Min. belanja ${formatRupiah(voucher.minSpend)}`}
                  </p>
                </div>
              </button>
            );
          })}
          {selected && (
            <button
              onClick={() => {
                onSelect(null);
                onOpenChange(false);
              }}
              className="w-full text-center text-xs text-neutral-500 underline"
            >
              Hapus voucher
            </button>
          )}
        </div>
      </BottomSheet>
    </>
  );
}

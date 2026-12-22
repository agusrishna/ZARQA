'use client';

import { Ticket } from 'lucide-react';
import { calcShippingDiscount, calcVoucherDiscount } from '@/lib/data/vouchers';
import { BottomSheet } from '@/components/ui/BottomSheet';
import type { Voucher } from '@/lib/types/voucher';
import { scopeLabel } from '@/lib/vouchers/scope';
import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/cn';

export function VoucherPicker({
  baseOf,
  shippingFee,
  shipping = false,
  selected,
  vouchers,
  onSelect,
  open,
  onOpenChange,
}: {
  // Goods total each voucher counts.
  baseOf: (voucher: Voucher) => number;
  // Shipping vouchers need the chosen courier's fee; null until one is chosen.
  shippingFee?: number | null;
  shipping?: boolean;
  selected: Voucher | null;
  vouchers: Voucher[];
  onSelect: (voucher: Voucher | null) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const savingOf = (voucher: Voucher) => shipping ? calcShippingDiscount(voucher, baseOf(voucher), shippingFee ?? 0) : calcVoucherDiscount(voucher, baseOf(voucher));
  const title = shipping ? 'Pilih Voucher Gratis Ongkir' : 'Pilih Voucher Diskon';
  return (
    <>
      <button
        onClick={() => onOpenChange(true)}
        className="flex w-full items-center justify-between rounded-lg border border-neutral-200 p-3 text-sm"
      >
        <span className="flex items-center gap-2 text-neutral-700">
          <Ticket size={16} />
          {selected ? `Voucher ${selected.code} diterapkan` : title}
        </span>
        {selected && <span className="font-semibold text-accent">-{formatRupiah(savingOf(selected))}</span>}
      </button>

      <BottomSheet open={open} onOpenChange={onOpenChange} title={title}>
        <div className="space-y-2">
          {vouchers.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">Belum ada voucher tersedia.</p>}
          {vouchers.map((voucher) => {
            const base = baseOf(voucher);
            const eligible = base > 0 && base >= voucher.minSpend;
            const discount = savingOf(voucher);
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
                  {scopeLabel(voucher) && <p className="text-xs text-neutral-700">{scopeLabel(voucher)}</p>}
                  <p className="text-xs text-neutral-500">
                    {eligible
                      ? shipping && shippingFee == null ? 'Potongan dihitung setelah ekspedisi dipilih' : `Hemat ${formatRupiah(discount)}`
                      : base <= 0 ? 'Tidak ada barang yang memenuhi syarat' : `Min. belanja ${formatRupiah(voucher.minSpend)}`}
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

import { formatRupiah } from '@/lib/format';

export function PriceBreakdown({
  subtotal,
  shippingFee,
  discount = 0,
  shippingDiscount = 0,
  bundleDiscount = 0,
  pointsDiscount = 0,
  codFee = 0,
}: {
  subtotal: number;
  shippingFee: number | null;
  discount?: number;
  shippingDiscount?: number;
  bundleDiscount?: number;
  pointsDiscount?: number;
  codFee?: number;
}) {
  const total = subtotal + (shippingFee ?? 0) - shippingDiscount - discount - bundleDiscount - pointsDiscount + codFee;

  return (
    <div className="space-y-1.5 rounded-lg border border-neutral-200 p-3 text-sm">
      <div className="flex justify-between text-neutral-600">
        <span>Subtotal</span>
        <span>{formatRupiah(subtotal)}</span>
      </div>
      <div className="flex justify-between text-neutral-600">
        <span>Ongkos Kirim</span>
        <span>{shippingFee === null ? 'Pilih ekspedisi' : formatRupiah(shippingFee)}</span>
      </div>
      {shippingDiscount > 0 && (
        <div className="flex justify-between text-accent">
          <span>Voucher Ongkir</span>
          <span>-{formatRupiah(shippingDiscount)}</span>
        </div>
      )}
      {bundleDiscount > 0 && (
        <div className="flex justify-between text-accent">
          <span>Hemat paket</span>
          <span>-{formatRupiah(bundleDiscount)}</span>
        </div>
      )}
      {discount > 0 && (
        <div className="flex justify-between text-accent">
          <span>Diskon Voucher</span>
          <span>-{formatRupiah(discount)}</span>
        </div>
      )}
      {pointsDiscount > 0 && (
        <div className="flex justify-between text-accent">
          <span>Potongan Poin</span>
          <span>-{formatRupiah(pointsDiscount)}</span>
        </div>
      )}
      {codFee > 0 && (
        <div className="flex justify-between text-neutral-600">
          <span>Biaya penanganan COD</span>
          <span>{formatRupiah(codFee)}</span>
        </div>
      )}
      <div className="flex justify-between border-t border-neutral-200 pt-1.5 font-semibold text-neutral-900">
        <span>Total</span>
        <span>{formatRupiah(total)}</span>
      </div>
    </div>
  );
}

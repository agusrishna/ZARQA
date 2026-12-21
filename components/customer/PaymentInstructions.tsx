'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Copy, Check } from 'lucide-react';
import type { Order } from '@/lib/types/order';
import { formatRupiah } from '@/lib/format';
import { formatCountdown, formatDeadline, paymentChannel, paymentGuide, secondsLeft } from '@/lib/payment/channels';
import { QrCode } from '@/components/customer/QrCode';

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs text-neutral-500">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <span className="break-all font-mono text-xl font-bold tracking-wider text-neutral-900">{value}</span>
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-md border border-accent px-2.5 py-1 text-xs font-semibold text-accent"
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}
        >
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? 'TERSALIN' : 'SALIN'}
        </button>
      </div>
    </div>
  );
}

/** Live countdown to the payment deadline. */
export function useSecondsLeft(deadline: string | number | undefined) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return secondsLeft(deadline, nowMs);
}

export function paymentDeadline(order: Order) {
  return order.payment.instructions?.expiry_time ?? order.reservation_expires_at;
}

/** Shopee-style waiting-for-payment card: deadline, amount, the code or QR, and how to pay. */
export function PaymentInstructions({ order, onPayWithCard }: { order: Order; onPayWithCard: () => void }) {
  const info = order.payment.instructions ?? {};
  const channel = paymentChannel(order.payment.channel);
  const deadline = paymentDeadline(order);
  const left = useSecondsLeft(deadline);
  const due = formatDeadline(deadline);
  const guide = paymentGuide(info, order.payment.channel);
  const [openGuide, setOpenGuide] = useState(0);
  const isCard = order.payment.channel === 'credit_card' || (!order.payment.channel && !!order.payment.snap_token);
  const hasBill = !!(info.va_number || info.bill_key || info.payment_code || info.qr_string || info.deeplink);
  const appName = order.payment.channel === 'shopeepay' ? 'ShopeePay' : 'GoPay';

  return (
    <div className="space-y-3">
      <section aria-label="Batas pembayaran" className="rounded-lg bg-accent p-4 text-center text-white">
        <p className="text-sm opacity-90">Total Pembayaran</p>
        <p className="text-2xl font-bold">{formatRupiah(order.financials.total)}</p>
        {left !== null && (
          <p className="mt-2 text-sm">
            {left > 0 ? <>Bayar dalam <span className="font-mono font-semibold">{formatCountdown(left)}</span></> : 'Batas waktu pembayaran habis'}
          </p>
        )}
        {due && <p className="text-xs opacity-80">Jatuh tempo {due} WIB</p>}
      </section>

      <section aria-label="Cara bayar" className="space-y-4 rounded-lg border border-neutral-200 bg-white p-4 text-sm">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
          <p className="font-semibold text-neutral-900">{channel?.label ?? 'Metode pembayaran'}</p>
          {info.bank && <span className="rounded bg-neutral-100 px-2 py-0.5 text-xs font-bold uppercase text-neutral-700">{info.bank}</span>}
        </div>

        {info.va_number && (
          <>
            <CopyRow label="No. Rekening Virtual Account" value={info.va_number} />
            <p className="text-xs text-neutral-500">Transfer tepat sesuai total. Bisa dari {(info.bank ?? '').toUpperCase() || 'bank yang sama'} atau bank lain lewat menu transfer Virtual Account.</p>
          </>
        )}
        {info.biller_code && <CopyRow label="Kode Perusahaan" value={info.biller_code} />}
        {info.bill_key && <CopyRow label="Kode Pembayaran" value={info.bill_key} />}
        {info.payment_code && <CopyRow label={`Kode Pembayaran ${info.store ?? ''}`.trim()} value={info.payment_code} />}
        {info.qr_string && (
          <div className="space-y-2 text-center">
            <QrCode value={info.qr_string} label={`Kode QR pembayaran ${formatRupiah(order.financials.total)}`} />
            <p className="text-xs text-neutral-500">Scan dengan aplikasi e-wallet atau m-Banking yang mendukung QRIS.</p>
          </div>
        )}
        {info.deeplink && (
          <a href={info.deeplink} rel="noopener noreferrer" className="block rounded-md bg-accent py-3 text-center font-semibold text-white">
            Buka {appName}
          </a>
        )}
        {isCard && !hasBill && (
          <button type="button" onClick={onPayWithCard} className="w-full rounded-md bg-accent py-3 font-semibold text-white">
            Bayar dengan Kartu
          </button>
        )}
        {!isCard && !hasBill && (
          <p className="rounded-md bg-amber-50 p-3 text-amber-900">Tagihan untuk pesanan ini belum dibuat. Tekan Ubah Metode Pembayaran lalu pilih metode.</p>
        )}

        {guide.length > 0 && (
          <div className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
            {guide.map((section, index) => (
              <div key={section.title}>
                <button
                  type="button"
                  aria-expanded={openGuide === index}
                  onClick={() => setOpenGuide(openGuide === index ? -1 : index)}
                  className="flex w-full items-center justify-between px-3 py-2.5 text-left font-medium text-neutral-900"
                >
                  {section.title}
                  <ChevronDown size={16} aria-hidden className={openGuide === index ? 'rotate-180 transition' : 'transition'} />
                </button>
                {openGuide === index && (
                  <ol className="list-decimal space-y-1 px-3 pb-3 pl-8 text-neutral-700">
                    {section.steps.map(step => <li key={step}>{step}</li>)}
                  </ol>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

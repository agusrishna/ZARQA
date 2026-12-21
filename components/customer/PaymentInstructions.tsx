'use client';

import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import type { Order } from '@/lib/types/order';
import { formatRupiah } from '@/lib/format';
import { formatCountdown, paymentChannel, paymentSteps, secondsLeft } from '@/lib/payment/channels';

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-lg font-semibold tracking-wide">{value}</span>
        <button
          type="button"
          className="flex items-center gap-1 text-xs font-semibold text-neutral-900"
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}
        >
          <Copy size={14} /> {copied ? 'Tersalin' : 'Salin'}
        </button>
      </div>
    </div>
  );
}

/** What a buyer needs to pay a pending order: deadline, amount, code and steps. */
export function PaymentInstructions({
  order,
  onPay,
  onCheck,
  checking,
  checkMessage,
}: {
  order: Order;
  onPay: () => void;
  onCheck: () => void;
  checking: boolean;
  checkMessage: string;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const info = order.payment.instructions ?? {};
  const channel = paymentChannel(order.payment.channel);
  const left = secondsLeft(info.expiry_time ?? order.reservation_expires_at, nowMs);
  const hasCode = !!(info.va_number || info.bill_key || info.payment_code);

  return (
    <section aria-label="Instruksi pembayaran" className="space-y-3 rounded-lg border border-neutral-200 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-neutral-900">Selesaikan Pembayaran</p>
        {left !== null && (
          <p className={left > 0 ? 'text-neutral-700' : 'text-red-700'}>
            {left > 0 ? <>Bayar dalam <span className="font-mono font-semibold">{formatCountdown(left)}</span></> : 'Batas waktu habis'}
          </p>
        )}
      </div>
      <div className="flex justify-between">
        <span className="text-neutral-500">{channel?.label ?? 'Metode pembayaran'}</span>
        <span className="font-semibold">{formatRupiah(order.financials.total)}</span>
      </div>
      {info.va_number && <CopyRow label="Nomor Virtual Account" value={info.va_number} />}
      {info.biller_code && <CopyRow label="Kode Perusahaan" value={info.biller_code} />}
      {info.bill_key && <CopyRow label="Kode Pembayaran" value={info.bill_key} />}
      {info.payment_code && <CopyRow label={`Kode Pembayaran ${info.store ?? ''}`.trim()} value={info.payment_code} />}
      {hasCode && (
        <ol className="list-decimal space-y-1 pl-5 text-neutral-700">
          {paymentSteps(info).map(step => <li key={step}>{step}</li>)}
        </ol>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onPay} className="flex-1 rounded-md bg-neutral-900 py-2.5 font-semibold text-white">
          {hasCode ? 'Lihat di Midtrans' : 'Bayar Sekarang'}
        </button>
        <button type="button" onClick={onCheck} disabled={checking} className="flex-1 rounded-md border border-neutral-300 py-2.5 font-semibold text-neutral-800 disabled:opacity-50">
          {checking ? 'Mengecek…' : 'Cek Status'}
        </button>
      </div>
      {checkMessage && <p role="status" className="text-xs text-neutral-600">{checkMessage}</p>}
    </section>
  );
}

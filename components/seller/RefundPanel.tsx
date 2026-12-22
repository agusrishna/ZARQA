'use client';

import { useState, type FormEvent } from 'react';
import { useRole } from '@/lib/auth/useRole';
import { useRefundAccount } from '@/lib/data/returns';
import { formatRupiah } from '@/lib/format';
import { resolveReturn } from '@/lib/functions/returns';
import { formatShippingTime } from '@/lib/shipping/status';
import { isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';

const WHY: Record<string, string> = {
  unsupported: 'Metode pembayaran ini tidak bisa direfund lewat Midtrans. Transfer ke rekening pembeli.',
  disabled: 'Refund otomatis sedang dimatikan di pengaturan.',
  mismatch: 'Data transaksi di Midtrans tidak cocok dengan pesanan. Periksa dulu di dashboard Midtrans.',
  rejected: 'Midtrans menolak refund ini. Periksa saldo dan status transaksinya, lalu coba lagi atau transfer.',
};

/** Progress of the order's refund, and what staff do when it cannot run by itself. */
export function RefundPanel({ order }: { order: Order }) {
  const { hasRole } = useRole();
  const canAct = hasRole('returns_manager', 'finance');
  const refund = order.refund;
  const manual = refund?.status === 'manual';
  const account = useRefundAccount(order.id, manual && canAct);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!refund) return null;

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Refund belum tersimpan.');
    } finally {
      setBusy(false);
    }
  }
  function sent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reference = String(new FormData(event.currentTarget).get('reference') ?? '').trim();
    void run(() => resolveReturn({ orderId: order.id, action: 'refund_sent', reference }));
  }

  return (
    <section aria-label="Refund" className="space-y-2 rounded-lg border border-neutral-200 bg-white p-3 text-sm">
      <p className="flex justify-between gap-3 font-medium"><span>Refund</span><span className="text-accent">{formatRupiah(refund.amount)}</span></p>
      {refund.status === 'queued' && <p role="status">Sedang diproses lewat Midtrans. Sistem mencoba lagi sendiri kalau belum berhasil.</p>}
      {refund.status === 'sent' && <p role="status">Sudah dikirim {refund.method === 'transfer' ? `lewat transfer (${refund.reference})` : 'lewat Midtrans'}{refund.sent_at ? ` · ${formatShippingTime(refund.sent_at)}` : ''}</p>}
      {manual && <>
        <p role="status" className="rounded-md bg-amber-50 p-2 text-amber-900">{isCod(order) ? 'Pesanan ini dibayar tunai ke kurir. Transfer refund ke rekening pembeli.' : WHY[refund.manual_reason ?? ''] ?? 'Refund perlu dikirim manual.'}</p>
        {canAct && <>
          <p>{account ? <>Rekening pembeli: <span className="font-mono">{account.bank} {account.number}</span> a.n. {account.name}</> : account === null ? 'Pembeli belum mengisi rekening.' : 'Memuat rekening…'}</p>
          <form onSubmit={sent} className="grid gap-2">
            <label>Nomor referensi transfer<input name="reference" required maxLength={100} className="block w-full rounded-md border border-neutral-300 p-2" /></label>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} className="min-h-10 rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">Refund sudah dikirim</button>
              {refund.manual_reason !== 'unsupported' && <button type="button" disabled={busy} onClick={() => void run(() => resolveReturn({ orderId: order.id, action: 'refund_retry' }))}
                className="min-h-10 rounded-md border border-neutral-300 px-4 disabled:opacity-50">Coba lewat Midtrans</button>}
            </div>
          </form>
        </>}
      </>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </section>
  );
}

'use client';

import { useState, type FormEvent } from 'react';
import { saveRefundAccount, useRefundAccount } from '@/lib/data/returns';
import { formatRupiah } from '@/lib/format';
import { formatShippingTime } from '@/lib/shipping/status';
import type { Order } from '@/lib/types/order';

const field = 'block w-full rounded-md border border-neutral-300 p-2';

function AccountForm({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const number = read('number').replace(/[\s.-]/g, '');
    if (!/^[0-9]{5,30}$/.test(number)) return setError('Nomor rekening hanya berisi angka, 5 sampai 30 digit.');
    setBusy(true);
    setError('');
    try {
      await saveRefundAccount(orderId, { bank: read('bank'), number, name: read('name') });
      onDone();
    } catch {
      setError('Rekening belum tersimpan. Coba lagi.');
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="grid gap-2">
      <label>Bank atau e-wallet<input name="bank" required maxLength={40} className={field} /></label>
      <label>Nomor rekening<input name="number" required inputMode="numeric" maxLength={40} className={field} /></label>
      <label>Nama pemilik rekening<input name="name" required maxLength={80} autoComplete="name" className={field} /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button disabled={busy} className="min-h-11 rounded-md bg-accent px-4 font-medium text-white disabled:opacity-50">Simpan rekening</button>
    </form>
  );
}

/** Where the buyer's money is, for a return or a shipment that failed. */
export function RefundStatus({ order }: { order: Order }) {
  const refund = order.refund;
  const [editing, setEditing] = useState(false);
  const manual = refund?.status === 'manual';
  const account = useRefundAccount(order.id, manual);
  if (!refund) return null;
  return (
    <section aria-label="Refund" className="space-y-2 rounded-lg border border-neutral-200 p-3 text-sm">
      <div className="flex justify-between gap-3"><h2 className="font-semibold">Refund</h2><strong className="text-accent">{formatRupiah(refund.amount)}</strong></div>
      <p role="status">
        {refund.status === 'queued' && 'Refund sedang diproses ke metode pembayaran yang kamu pakai.'}
        {refund.status === 'sent' && `Refund sudah dikirim${refund.sent_at ? ` pada ${formatShippingTime(refund.sent_at)}` : ''}. Waktu masuknya mengikuti bank atau penyedia pembayaran.`}
        {manual && (account ? 'Rekening tersimpan. Kami akan mentransfer refund ke rekening ini.' : 'Refund dikirim lewat transfer. Isi rekening tujuannya.')}
      </p>
      {refund.status === 'sent' && refund.method === 'transfer' && refund.reference && <p className="text-xs text-neutral-600">Referensi transfer: {refund.reference}</p>}
      {manual && account && !editing && (
        <p className="flex items-center justify-between gap-3 rounded-md bg-neutral-100 p-2">
          <span>{account.bank} · {account.number}<br />{account.name}</span>
          <button type="button" onClick={() => setEditing(true)} className="min-h-10 px-2 text-accent">Ubah</button>
        </p>
      )}
      {manual && account !== undefined && (!account || editing) && <AccountForm orderId={order.id} onDone={() => setEditing(false)} />}
    </section>
  );
}

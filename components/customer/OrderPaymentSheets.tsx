'use client';

import { useState } from 'react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { PaymentMethodPicker } from '@/components/customer/PaymentMethodPicker';
import { cancelUnpaidOrder, changePaymentMethod } from '@/lib/functions/callable';
import { CANCEL_REASONS, rememberPaymentChannel } from '@/lib/payment/channels';

function errorText(err: unknown, fallback: string) {
  return err instanceof Error && err.message && !err.message.startsWith('internal') ? err.message : fallback;
}

/** Pick another payment method for an unpaid order. The old bill is closed first. */
export function ChangePaymentSheet({
  orderId, current, open, onOpenChange, onDone,
}: {
  orderId: string;
  current: string | null | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: 'started' | 'paid') => void;
}) {
  const [picked, setPicked] = useState<string | null>(current ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (!picked) return;
    setBusy(true);
    setError('');
    try {
      const result = await changePaymentMethod(orderId, picked);
      rememberPaymentChannel(window.localStorage, picked);
      onOpenChange(false);
      onDone?.(result);
    } catch (err) {
      setError(errorText(err, 'Metode pembayaran belum bisa diganti. Coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next); }}
      title="Pilih Metode Pembayaran"
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button className="w-full" onClick={confirm} disabled={busy || !picked || picked === current}>
            {busy ? 'Memproses…' : 'Konfirmasi'}
          </Button>
        </div>
      }
    >
      <p className="mb-3 text-xs text-neutral-500">Tagihan lama ditutup dulu, lalu tagihan baru dibuat. Batas waktu bayar tidak berubah.</p>
      <PaymentMethodPicker selected={picked} onSelect={setPicked} disabled={busy} />
    </BottomSheet>
  );
}

/** Shopee-style cancel: pick a reason, then the server closes the bill and releases the order. */
export function CancelOrderSheet({
  orderId, open, onOpenChange, onDone,
}: {
  orderId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: (result: 'cancelled' | 'paid') => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (!reason) return;
    setBusy(true);
    setError('');
    try {
      const result = await cancelUnpaidOrder(orderId, reason);
      onOpenChange(false);
      onDone?.(result);
    } catch (err) {
      setError(errorText(err, 'Pesanan belum bisa dibatalkan. Coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next); }}
      title="Pilih Alasan Pembatalan"
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button className="w-full" onClick={confirm} disabled={busy || !reason}>
            {busy ? 'Membatalkan…' : 'Batalkan Pesanan'}
          </Button>
        </div>
      }
    >
      <p className="mb-3 rounded-md bg-neutral-50 p-2.5 text-xs text-neutral-600">
        Semua produk di pesanan ini ikut dibatalkan. Voucher dan poin yang dipakai dikembalikan.
      </p>
      <div role="radiogroup" aria-label="Alasan pembatalan" className="divide-y divide-neutral-100">
        {CANCEL_REASONS.map(option => (
          <label key={option.id} className="flex cursor-pointer items-center justify-between gap-3 py-3 text-sm text-neutral-800">
            {option.label}
            <input type="radio" name="cancel-reason" checked={reason === option.id} disabled={busy}
              onChange={() => setReason(option.id)} className="h-4 w-4 accent-[var(--accent)]" />
          </label>
        ))}
      </div>
    </BottomSheet>
  );
}

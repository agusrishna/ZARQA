'use client';

import { Suspense, use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { doc, onSnapshot } from 'firebase/firestore';
import { CheckCircle2, XCircle } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { refreshPaymentStatus } from '@/lib/functions/callable';
import type { Order } from '@/lib/types/order';
import { formatRupiah } from '@/lib/format';
import { PaymentInstructions } from '@/components/customer/PaymentInstructions';
import { ChangePaymentSheet } from '@/components/customer/OrderPaymentSheets';

const CHECK_MESSAGE: Record<string, string> = {
  settlement: 'Pembayaran diterima.',
  capture: 'Pembayaran diterima.',
  pending: 'Pembayaran belum diterima. Selesaikan pembayaran lalu cek lagi.',
  not_started: 'Belum ada tagihan. Pilih metode pembayaran dulu.',
  throttled: 'Baru saja dicek. Tunggu beberapa detik lalu coba lagi.',
  expire: 'Batas waktu pembayaran sudah habis.',
  cancel: 'Pembayaran dibatalkan.',
  deny: 'Pembayaran ditolak.',
  review: 'Pembayaran sedang diperiksa tim ZARQA.',
};

/** Shopee's "Menunggu Pembayaran" page: the bill, a countdown, and how to pay it. */
export default function PayOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<p role="status" className="p-6 text-center text-neutral-500">Memuat pembayaran…</p>}><PayOrder id={id} /></Suspense>;
}

function PayOrder({ id }: { id: string }) {
  const search = useSearchParams();
  const [state, setState] = useState<{ id: string; order: Order | null; error: boolean }>();
  const [changing, setChanging] = useState(search.get('ubah') === '1');
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const invalid = !id || id.includes('/');

  useEffect(() => {
    if (invalid) return;
    return onSnapshot(doc(db, 'orders', id), (snap) => {
      setState({ id, order: snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Order, 'id'>) } : null, error: false });
    }, () => setState({ id, order: null, error: true }));
  }, [id, invalid]);

  const order = state?.id === id ? state.order : null;
  const pending = order?.payment.status === 'pending' && order.status === 'awaiting_payment';
  useEffect(() => {
    // A late notification must not leave a paid order waiting: ask Midtrans once on open.
    if (pending) refreshPaymentStatus(id).catch(() => {});
  }, [id, pending]);

  if (invalid) return <p role="alert" className="p-6 text-center text-red-700">Nomor pesanan tidak valid.</p>;
  if (!state || state.id !== id) return <p role="status" className="p-6 text-center text-neutral-500">Memuat pembayaran…</p>;
  if (state.error) return <p role="alert" className="p-6 text-center text-red-700">Pembayaran belum dapat dimuat. Coba lagi.</p>;
  if (!order) return <p role="status" className="p-6 text-center text-neutral-500">Pesanan tidak ditemukan.</p>;

  const detail = `/orders/${encodeURIComponent(order.id)}`;

  if (order.payment.status === 'paid') {
    return (
      <div className="space-y-4 p-6 text-center">
        <CheckCircle2 size={56} className="mx-auto text-accent" aria-hidden />
        <h1 className="text-lg font-semibold text-neutral-900">Pembayaran Berhasil</h1>
        <p className="text-sm text-neutral-600">{formatRupiah(order.financials.total)} untuk pesanan {order.id} sudah kami terima. Pesananmu segera dikemas.</p>
        <Link href={detail} className="block rounded-md bg-accent py-3 font-semibold text-white">Lihat Pesanan</Link>
        <Link href="/" className="block rounded-md border border-neutral-300 py-3 font-semibold text-neutral-800">Belanja Lagi</Link>
      </div>
    );
  }
  if (order.payment.status === 'cod') {
    return (
      <div className="space-y-4 p-6 text-center">
        <CheckCircle2 size={56} className="mx-auto text-accent" aria-hidden />
        <h1 className="text-lg font-semibold text-neutral-900">Bayar di Tempat</h1>
        <p className="text-sm text-neutral-600">Tidak ada yang perlu dibayar sekarang. Siapkan {formatRupiah(order.financials.total)} untuk kurir saat paket datang.</p>
        <Link href={detail} className="block rounded-md bg-accent py-3 font-semibold text-white">Lihat Pesanan</Link>
      </div>
    );
  }
  if (!pending) {
    return (
      <div className="space-y-4 p-6 text-center">
        <XCircle size={56} className="mx-auto text-neutral-400" aria-hidden />
        <h1 className="text-lg font-semibold text-neutral-900">Pesanan Dibatalkan</h1>
        <p className="text-sm text-neutral-600">Pesanan ini sudah tidak menunggu pembayaran.</p>
        <Link href={detail} className="block rounded-md bg-accent py-3 font-semibold text-white">Lihat Pesanan</Link>
      </div>
    );
  }

  async function check() {
    setChecking(true);
    setMessage('');
    try {
      const result = await refreshPaymentStatus(id);
      setMessage(CHECK_MESSAGE[result] ?? 'Status pembayaran diperbarui.');
    } catch {
      setMessage('Status pembayaran belum bisa dicek. Coba lagi.');
    } finally {
      setChecking(false);
    }
  }

  function payWithCard() {
    const token = order?.payment.snap_token;
    if (!token || token.startsWith('MOCK-') || !window.snap) {
      setMessage('Halaman kartu belum siap. Muat ulang lalu coba lagi.');
      return;
    }
    window.snap.pay(token, {
      onSuccess: () => { void check(); },
      onPending: () => { void check(); },
      onClose: () => { refreshPaymentStatus(id).catch(() => {}); },
    });
  }

  return (
    <div className="space-y-3 bg-neutral-50 p-4 pb-28">
      <h1 className="text-lg font-semibold text-neutral-900">Menunggu Pembayaran</h1>
      <PaymentInstructions order={order} onPayWithCard={payWithCard} />
      {message && <p role="status" className="text-center text-sm text-neutral-700">{message}</p>}

      <div className="fixed bottom-0 left-0 right-0 z-30 mx-auto grid w-full max-w-3xl grid-cols-2 gap-2 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button type="button" onClick={() => setChanging(true)} className="rounded-md border border-neutral-300 py-2.5 text-sm font-semibold text-neutral-800">
          Ubah Metode
        </button>
        <button type="button" onClick={check} disabled={checking} className="rounded-md bg-accent py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {checking ? 'Mengecek…' : 'Cek Status Bayar'}
        </button>
        <Link href={detail} className="col-span-2 py-1 text-center text-sm font-medium text-accent">Lihat Detail Pesanan</Link>
      </div>

      <ChangePaymentSheet key={order.payment.channel ?? 'none'} orderId={order.id} current={order.payment.channel}
        open={changing} onOpenChange={setChanging}
        onDone={(result) => setMessage(result === 'paid' ? 'Pesanan ini ternyata sudah dibayar.' : 'Tagihan baru sudah dibuat.')} />
    </div>
  );
}

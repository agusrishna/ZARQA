import type { Timestamp } from 'firebase/firestore';

// Written only by Cloud Functions (checkout, Midtrans webhook, expiry scheduler).
export interface PaymentReconciliation {
  orderId: string;
  reason: string;
  status?: string;
  providerStatus?: string;
  checks?: number;
  updatedAt?: Timestamp;
}

const reasonLabels: Record<string, string> = {
  snap_unconfirmed: 'Pembuatan Snap tidak terkonfirmasi',
  late_payment: 'Pembayaran masuk setelah pesanan tidak lagi menunggu bayar',
  'Identity mismatch': 'Identitas transaksi Midtrans tidak cocok',
  'Review fraud status': 'Pembayaran ditandai untuk pemeriksaan fraud',
  'Amount mismatch': 'Nominal pembayaran berbeda dari total pesanan',
  'Invalid amount': 'Nominal pembayaran tidak valid',
  'Unknown order': 'Pesanan tidak ditemukan',
  'Transaction already assigned': 'Transaksi sudah tercatat untuk pesanan lain',
  status_identity_mismatch: 'Status Midtrans milik pesanan lain',
  payment_pending: 'Pembayaran masih terbuka saat reservasi habis',
  payment_capture: 'Pembayaran kartu menunggu keputusan fraud',
  payment_authorize: 'Pembayaran kartu baru diotorisasi',
  payment_refund: 'Pembayaran sudah dikembalikan',
  payment_partial_refund: 'Pembayaran dikembalikan sebagian',
};

export function reconciliationReason(reason: string) {
  return reasonLabels[reason] ?? `Perlu diperiksa (${reason || 'tanpa alasan'})`;
}

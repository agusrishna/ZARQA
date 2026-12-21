/** Payment channels the buyer picks at checkout. The server maps each to one Snap method. */
export type PaymentChannelGroup = 'va' | 'wallet' | 'card' | 'store';

export interface PaymentChannel {
  id: string;
  label: string;
  group: PaymentChannelGroup;
}

export const PAYMENT_GROUPS: Record<PaymentChannelGroup, string> = {
  va: 'Transfer Bank (Virtual Account)',
  wallet: 'QRIS & E-Wallet',
  card: 'Kartu Kredit/Debit',
  store: 'Bayar di Gerai',
};

export const PAYMENT_CHANNELS: PaymentChannel[] = [
  { id: 'bca_va', label: 'BCA Virtual Account', group: 'va' },
  { id: 'bni_va', label: 'BNI Virtual Account', group: 'va' },
  { id: 'bri_va', label: 'BRI Virtual Account', group: 'va' },
  { id: 'mandiri_bill', label: 'Mandiri Bill Payment', group: 'va' },
  { id: 'permata_va', label: 'Permata Virtual Account', group: 'va' },
  { id: 'qris', label: 'QRIS', group: 'wallet' },
  { id: 'gopay', label: 'GoPay', group: 'wallet' },
  { id: 'shopeepay', label: 'ShopeePay', group: 'wallet' },
  { id: 'credit_card', label: 'Kartu Kredit/Debit', group: 'card' },
  { id: 'indomaret', label: 'Indomaret', group: 'store' },
  { id: 'alfamart', label: 'Alfamart', group: 'store' },
];

const LAST_CHANNEL_KEY = 'zarqa:last-payment-channel';

export function paymentChannel(id: string | undefined | null): PaymentChannel | null {
  return PAYMENT_CHANNELS.find(channel => channel.id === id) ?? null;
}

/** The channel the buyer used last time on this device, like Shopee does. */
export function lastPaymentChannel(storage: Pick<Storage, 'getItem'> | undefined): string | null {
  try {
    const id = storage?.getItem(LAST_CHANNEL_KEY);
    return paymentChannel(id)?.id ?? null;
  } catch {
    return null;
  }
}

export function rememberPaymentChannel(storage: Pick<Storage, 'setItem'> | undefined, id: string) {
  try {
    storage?.setItem(LAST_CHANNEL_KEY, id);
  } catch {
    // Private mode: the buyer just picks again next time.
  }
}

/** Short steps for the instructions Midtrans gave for a pending payment. */
export function paymentSteps(instructions: { payment_type?: string; bank?: string; bill_key?: string; payment_code?: string; va_number?: string }): string[] {
  if (instructions.va_number) {
    const bank = (instructions.bank ?? '').toUpperCase();
    return [
      bank ? `Buka m-banking, internet banking, atau ATM ${bank}.` : 'Buka m-banking, internet banking, atau ATM bank Anda.',
      'Pilih menu Transfer › Virtual Account.',
      'Masukkan nomor Virtual Account di atas.',
      'Pastikan nominal sesuai total, lalu konfirmasi.',
    ];
  }
  if (instructions.bill_key) {
    return [
      'Buka Livin\' by Mandiri atau ATM Mandiri.',
      'Pilih Bayar › Multipayment, lalu masukkan Kode Perusahaan.',
      'Masukkan Kode Pembayaran di atas, lalu konfirmasi.',
    ];
  }
  if (instructions.payment_code) {
    return [
      'Datang ke kasir gerai pilihan Anda.',
      'Sebutkan pembayaran Midtrans dan tunjukkan kode pembayaran di atas.',
      'Bayar sesuai total dan simpan struknya.',
    ];
  }
  return ['Tekan "Bayar Sekarang" dan ikuti petunjuk di jendela pembayaran.'];
}

/** Seconds left until a Midtrans "YYYY-MM-DD HH:mm:ss" Jakarta time, or until an epoch-seconds deadline. */
export function secondsLeft(deadline: string | number | undefined, nowMs: number): number | null {
  if (deadline === undefined) return null;
  const ms = typeof deadline === 'number'
    ? deadline * 1000
    : Date.parse(deadline.replace(' ', 'T') + '+07:00');
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((ms - nowMs) / 1000));
}

export function formatCountdown(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map(n => String(n).padStart(2, '0')).join(':');
}

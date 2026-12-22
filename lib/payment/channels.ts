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

/** Cash on delivery: offered beside these at checkout, never a Midtrans channel. */
export const COD_CHANNEL = { id: 'cod', label: 'Bayar di Tempat (COD)' };

const LAST_CHANNEL_KEY = 'zarqa:last-payment-channel';

export function paymentChannel(id: string | undefined | null): PaymentChannel | null {
  return PAYMENT_CHANNELS.find(channel => channel.id === id) ?? null;
}

/** The channel the buyer used last time on this device, like Shopee does. */
export function lastPaymentChannel(storage: Pick<Storage, 'getItem'> | undefined): string | null {
  try {
    const id = storage?.getItem(LAST_CHANNEL_KEY);
    return id === COD_CHANNEL.id ? id : paymentChannel(id)?.id ?? null;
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

/** Reasons a buyer can give for cancelling an unpaid order; ids match the server's list. */
export const CANCEL_REASONS: Array<{ id: string; label: string }> = [
  { id: 'change_address', label: 'Ingin mengubah alamat pengiriman' },
  { id: 'change_items', label: 'Ingin mengubah pesanan (ukuran, warna, jumlah)' },
  { id: 'change_payment', label: 'Ingin mengganti metode pembayaran' },
  { id: 'voucher', label: 'Ingin memakai voucher' },
  { id: 'not_needed', label: 'Tidak jadi membeli' },
  { id: 'other', label: 'Lainnya' },
];

export interface PaymentGuideSection {
  title: string;
  steps: string[];
}

/** How-to-pay sections, one per place the buyer can pay from (m-Banking, ATM, …). */
export function paymentGuide(instructions: { bank?: string; va_number?: string; bill_key?: string; payment_code?: string; store?: string; qr_string?: string; deeplink?: string }, channelId?: string | null): PaymentGuideSection[] {
  if (instructions.va_number) {
    const bank = (instructions.bank ?? '').toUpperCase() || 'bank Anda';
    return [
      { title: `m-Banking ${bank}`, steps: [
        `Buka aplikasi m-Banking ${bank} lalu masuk.`,
        'Pilih menu Transfer › Virtual Account.',
        'Masukkan nomor Virtual Account di atas.',
        'Periksa nama dan total tagihan, lalu konfirmasi dengan PIN.',
      ] },
      { title: `Internet Banking ${bank}`, steps: [
        `Masuk ke internet banking ${bank}.`,
        'Pilih Transfer Dana › Transfer ke Virtual Account.',
        'Masukkan nomor Virtual Account, lalu periksa total tagihan.',
        'Konfirmasi dengan token atau kode OTP.',
      ] },
      { title: `ATM ${bank}`, steps: [
        'Masukkan kartu ATM dan PIN.',
        'Pilih Transaksi Lainnya › Transfer › Virtual Account.',
        'Masukkan nomor Virtual Account, lalu periksa total tagihan.',
        'Pilih Benar/Ya untuk membayar dan simpan struknya.',
      ] },
    ];
  }
  if (instructions.bill_key) {
    return [
      { title: "Livin' by Mandiri", steps: [
        "Buka Livin' by Mandiri, pilih Bayar › E-Commerce/Multipayment.",
        'Cari Midtrans atau masukkan Kode Perusahaan di atas.',
        'Masukkan Kode Pembayaran, periksa total, lalu konfirmasi dengan PIN.',
      ] },
      { title: 'ATM Mandiri', steps: [
        'Pilih Bayar/Beli › Lainnya › Multi Payment.',
        'Masukkan Kode Perusahaan, lalu Kode Pembayaran di atas.',
        'Periksa total tagihan, lalu pilih Ya.',
      ] },
    ];
  }
  if (instructions.payment_code) {
    const store = instructions.store ? instructions.store[0].toUpperCase() + instructions.store.slice(1) : 'gerai';
    return [{ title: `Bayar di ${store}`, steps: [
      `Datang ke kasir ${store} terdekat.`,
      'Bilang ingin membayar tagihan Midtrans, lalu tunjukkan kode pembayaran di atas.',
      'Bayar sesuai total dan simpan struknya. Status pesanan berubah otomatis.',
    ] }];
  }
  if (instructions.qr_string) {
    return [{ title: 'Scan QRIS', steps: [
      'Buka aplikasi e-wallet atau m-Banking yang mendukung QRIS.',
      'Pilih Scan/Bayar, lalu arahkan kamera ke kode QR di atas. Bisa juga simpan screenshot lalu unggah dari galeri.',
      'Periksa nama merchant dan total, lalu konfirmasi pembayaran.',
    ] }];
  }
  if (instructions.deeplink) {
    const app = channelId === 'shopeepay' ? 'ShopeePay' : 'GoPay';
    return [{ title: `Bayar dengan ${app}`, steps: [
      `Tekan tombol Buka ${app} di atas.`,
      'Periksa total tagihan di aplikasi, lalu konfirmasi dengan PIN.',
      'Kembali ke ZARQA. Status pesanan berubah otomatis.',
    ] }];
  }
  return [];
}

/** "22 Des 2026, 21:03" in Jakarta time, for a deadline given as Midtrans text or epoch seconds. */
export function formatDeadline(deadline: string | number | undefined): string | null {
  const left = secondsLeft(deadline, 0);
  if (left === null) return null;
  return new Date(left * 1000).toLocaleString('id-ID', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  });
}

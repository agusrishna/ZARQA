// Why Biteship refused a pickup, for staff. Codes: https://biteship.com/en/docs/api/orders/error
const inactive = 'Kurir ini belum diaktifkan di akun Biteship. Aktifkan di dashboard Biteship, lalu coba lagi.';
const noCod = 'Layanan kurir ini tidak menerima COD.';
const address = 'Biteship menolak alamat, kontak, atau titik lokasi. Periksa data gudang dan pembeli.';

const REASONS: Record<number, string> = {
  40002001: inactive, 40002002: inactive, 40002070: inactive,
  40002009: noCod, 40002031: noCod,
  40002026: 'Kurir ini tidak dikenal Biteship.',
  40002027: 'Layanan kurir ini tidak dikenal Biteship.',
  40002028: 'COD untuk kurir ini belum aktif di akun Biteship. Aktifkan lewat Biteship lalu coba lagi, atau batalkan pesanannya.',
  40002030: 'Nominal COD melebihi batas Rp15.000.000.',
  40002037: 'Di luar jam layanan kurir ini. Coba lagi pada jam operasional.',
  42200000: 'Kuota pengiriman bulanan di Biteship sudah habis.',
  42200002: 'Paket langganan Biteship belum mencakup layanan ini, misalnya COD.',
};

export function pickupRefusal(code: number): string {
  if (REASONS[code]) return REASONS[code];
  if (code >= 40002010 && code <= 40002025 && code !== 40002013 && code !== 40002021) return address;
  return `Biteship menolak permintaan ini (kode ${code}).`;
}

/** The message for a `refused_<code>` issue from the pickup function. */
export function refusalFromIssue(issue: string): string | null {
  const code = /^refused_(\d+)$/.exec(issue)?.[1];
  return code ? `Belum ada kurir yang dipesan. ${pickupRefusal(Number(code))}` : null;
}

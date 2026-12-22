import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/components/customer/LegalPage';

export const metadata: Metadata = { title: 'Syarat dan Ketentuan · ZARQA', description: 'Aturan belanja, pembayaran, pengiriman, dan retur di ZARQA.' };

const SECTIONS: LegalSection[] = [
  { title: 'Akun', points: [
    'Isi data yang benar dan jaga kerahasiaan password.',
    'Kalau kamu belum berusia 18 tahun, belanjalah dengan izin orang tua atau wali.',
    'Kami dapat menolak pesanan atau membatasi akun yang dipakai untuk penipuan atau penyalahgunaan.',
  ] },
  { title: 'Produk dan harga', points: [
    'Harga dalam rupiah. Ongkir, potongan, dan biaya lain tampil sebelum kamu membuat pesanan.',
    'Warna di layar bisa sedikit berbeda dari barang asli. Periksa panduan ukuran sebelum membeli.',
    'Kalau terjadi kesalahan harga atau stok yang jelas, kami menghubungi kamu. Pesanan yang batal dan sudah dibayar dikembalikan dananya.',
  ] },
  { title: 'Pesanan dan pembayaran', points: [
    'Pesanan yang belum dibayar batal otomatis setelah batas waktu di halaman pesanan lewat.',
    'Pembayaran diproses oleh Midtrans. Ikuti petunjuk di halaman pesanan dan jangan transfer ke rekening lain.',
    'Bayar di Tempat (COD) tersedia untuk alamat, kurir, dan nilai pesanan tertentu, dan dapat dikenai biaya penanganan. COD dapat ditutup sementara kalau paket berulang kali tidak diterima.',
    'Pesanan yang belum dibayar bisa kamu batalkan sendiri dari halaman pesanan.',
  ] },
  { title: 'Pre-Order', text: 'Produk Pre-Order dikirim dalam jumlah hari yang tertulis di halaman produk dan pesanan.' },
  { title: 'Pengiriman', points: [
    'Perkiraan tiba berasal dari kurir dan bisa berubah.',
    'Pastikan alamat dan nomor telepon benar. Untuk pengiriman instan, pastikan titik lokasinya tepat.',
    'Kalau paket hilang, rusak, atau kembali ke kami, hubungi kami supaya bisa dikirim ulang atau dikembalikan dananya.',
  ] },
  { title: 'Retur dan refund', points: [
    'Ajukan retur dari detail pesanan sebelum batas waktu yang tampil di sana, dengan alasan dan foto bila diminta.',
    'Refund diproses setelah barang kami terima dan periksa. Untuk metode yang mendukung, dana kembali lewat metode pembayaran semula. Untuk metode lain dan COD, dana ditransfer ke rekening yang kamu isi.',
    'Poin yang didapat dari barang yang direfund ikut ditarik.',
  ] },
  { title: 'Voucher dan poin', text: 'Voucher berlaku sesuai syarat, kuota, dan masa berlakunya. Poin ZARQA hanya bisa dipakai di toko ini, tidak bisa diuangkan, dan bisa hangus setelah lama tidak dipakai atau saat akun dihapus.' },
  { title: 'Ulasan dan chat', text: 'Tulis ulasan yang jujur dari pengalamanmu sendiri. Jangan mengirim data pribadi orang lain, kata kasar, atau isi yang melanggar hukum.' },
  { title: 'Hak konsumen dan sengketa', text: 'Ketentuan ini tidak mengurangi hak kamu menurut hukum perlindungan konsumen Indonesia. Kalau ada masalah, hubungi kami lebih dulu. Hukum yang berlaku adalah hukum Republik Indonesia.' },
];

export default function TermsPage() {
  return <LegalPage title="Syarat dan Ketentuan" sections={SECTIONS}
    intro="Aturan ini berlaku saat kamu membuat akun atau berbelanja di ZARQA."
    other={{ href: '/privasi', label: 'Kebijakan Privasi' }} />;
}

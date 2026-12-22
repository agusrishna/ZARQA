import type { Metadata } from 'next';
import { LegalPage, type LegalSection } from '@/components/customer/LegalPage';

export const metadata: Metadata = { title: 'Kebijakan Privasi · ZARQA', description: 'Data yang ZARQA simpan, gunanya, dan cara menghapusnya.' };

// Every line describes what the app really does. Change it together with the code.
const SECTIONS: LegalSection[] = [
  { title: 'Data yang kami simpan', points: [
    'Akun: nama dan email. Password disimpan dalam bentuk teracak oleh Firebase Authentication, jadi kami tidak bisa membacanya.',
    'Pengiriman: nama penerima, nomor telepon, alamat, dan titik lokasi kalau kamu menambahkannya.',
    'Belanja: isi keranjang, produk favorit, pesanan, status pembayaran, poin, voucher, dan ulasan.',
    'Percakapan: pesan dan foto yang kamu kirim lewat chat, serta alasan dan foto pengajuan retur.',
    'Rekening refund: nama bank, nomor, dan nama pemilik rekening, hanya kalau refund harus dikirim lewat transfer. Data ini dihapus setelah refund tercatat selesai.',
    'Notifikasi HP: kode perangkat dari browser, hanya kalau kamu menyalakannya. Kode ini dihapus saat kamu mematikannya, keluar, atau menghapus akun.',
    'Kunjungan: jumlah halaman yang dibuka, asal kunjungan, dan kecepatan halaman dengan kode acak, tanpa nama atau alamat IP.',
  ] },
  { title: 'Untuk apa data dipakai', text: 'Kami memproses data untuk menjalankan pesananmu, memenuhi kewajiban pembukuan, dan menjaga keamanan toko. Pengumuman promosi hanya dikirim kalau kamu menyetujuinya, dan bisa dimatikan kapan saja di Pengaturan Akun.', points: [
    'Memproses pembayaran, pengiriman, retur, dan refund.',
    'Menjawab pertanyaanmu dan memberi kabar tentang pesanan.',
    'Mencegah penyalahgunaan, misalnya pesanan COD yang berulang kali tidak diterima.',
    'Memperbaiki toko berdasarkan angka kunjungan yang tidak menyebut nama.',
  ] },
  { title: 'Siapa yang menerima data', text: 'Kami tidak menjual datamu. Data hanya dibagikan sejauh diperlukan kepada:', points: [
    'Midtrans, untuk memproses pembayaran. Data kartu kamu isi langsung di halaman Midtrans dan tidak kami simpan.',
    'Biteship dan kurir yang kamu pilih, untuk mengantar paket.',
    'Google (Firebase dan Google Cloud), sebagai tempat aplikasi dan data disimpan. Sebagian pemrosesan berjalan di server di luar Indonesia.',
    'Google juga memproses isi chat dan data pesanan terkait lewat layanan AI saat staf meminta konsep balasan. Nama, nomor telepon, dan alamat dari akunmu tidak ikut dikirim, dan staf memeriksa konsep itu sebelum membalas.',
    'Layanan notifikasi browser atau HP kamu (Google, Apple, atau Mozilla), untuk mengantar notifikasi yang kamu nyalakan.',
    'Pihak berwenang, kalau diwajibkan oleh hukum.',
  ] },
  { title: 'Berapa lama data disimpan', points: [
    'Data akun disimpan selama akunmu aktif.',
    'Notifikasi pesanan dihapus setelah 90 hari.',
    'Data pesanan disimpan selama diperlukan untuk pembukuan, pajak, dan penyelesaian sengketa.',
    'Salinan cadangan dapat menyimpan data yang sudah dihapus sampai masa simpan cadangan itu habis.',
  ] },
  { title: 'Hak kamu', text: 'Kamu berhak mengetahui, melihat, memperbaiki, dan meminta salinan datamu, menarik persetujuan, membatasi atau menolak pemrosesan, serta meminta penghapusan. Alamat bisa diubah di Pengaturan Akun. Untuk permintaan lain, hubungi kami lewat kontak di bawah.' },
  { title: 'Menghapus akun', text: 'Buka Saya › Pengaturan Akun › Hapus Akun. Profil, alamat, keranjang, favorit, notifikasi, poin, chat, dan foto dihapus. Data pesanan tetap kami simpan untuk pembukuan, tetapi nama, nomor telepon, alamat jalan, dan titik lokasinya dihapus. Ulasan tetap tampil tanpa namamu. Akun hanya bisa dihapus kalau tidak ada lagi yang belum selesai: pesanan, retur dan masa pengajuannya, refund, pembayaran yang diperiksa, atau penutupan COD.' },
  { title: 'Penyimpanan di perangkatmu', text: 'Kami memakai satu cookie agar kamu tetap masuk, serta penyimpanan browser untuk sesi masuk, asal kunjungan sampai 30 hari, dan kode kunjungan acak. Google memakai App Check untuk memastikan permintaan berasal dari toko ini. Halaman pembayaran Midtrans dapat memakai cookie miliknya sendiri.' },
  { title: 'Keamanan', text: 'Koneksi dienkripsi, dan akses staf dibatasi sesuai tugasnya. Kalau terjadi kebocoran yang berdampak pada datamu, kami memberi tahu kamu dan pihak berwenang sesuai aturan yang berlaku.' },
  { title: 'Perubahan', text: 'Kalau kebijakan ini berubah, tanggal di atas ikut berubah. Perubahan penting kami umumkan di toko.' },
];

export default function PrivacyPage() {
  return <LegalPage title="Kebijakan Privasi" sections={SECTIONS}
    intro="Halaman ini menjelaskan data pribadi yang ZARQA kumpulkan saat kamu berbelanja, gunanya, dan pilihan yang kamu punya."
    other={{ href: '/syarat-ketentuan', label: 'Syarat dan Ketentuan' }} />;
}

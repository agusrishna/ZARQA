import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Pusat Bantuan · ZARQA' };

const TOPICS: Array<{ id: string; title: string; faqs: Array<{ q: string; a: string }> }> = [
  {
    id: 'pembayaran', title: 'Pembayaran', faqs: [
      { q: 'Berapa lama batas waktu pembayaran?', a: 'Selesaikan pembayaran dalam 24 jam setelah pesanan dibuat. Hitung mundurnya tampil di halaman pesanan. Lewat dari itu, pesanan batal otomatis dan stoknya dilepas.' },
      { q: 'Sudah bayar tapi status belum berubah?', a: 'Status biasanya berubah sendiri dalam beberapa menit. Buka pesanan di menu Pesanan Saya: halaman itu menanyakan status langsung ke penyedia pembayaran.' },
      { q: 'Metode pembayaran apa saja yang tersedia?', a: 'Transfer Virtual Account (BCA, BNI, BRI, Mandiri, Permata), QRIS, GoPay, ShopeePay, kartu kredit/debit, serta bayar tunai di Indomaret dan Alfamart. Bayar di Tempat (COD) muncul di checkout kalau toko membukanya dan ekspedisimu melayaninya.' },
      { q: 'Bagaimana cara kerja COD?', a: 'Pesanan langsung diproses tanpa bayar di awal. Siapkan uang tunai sesuai total, bayar ke kurir, lalu terima paketnya. Pesanan COD bisa dibatalkan selama pengirimannya belum diatur. Kalau paket COD berulang kali tidak diterima, pilihan COD di akunmu dijeda sementara.' },
    ],
  },
  {
    id: 'pengiriman', title: 'Pengiriman', faqs: [
      { q: 'Kapan pesanan dikirim?', a: 'Pesanan dikemas setelah pembayaran diterima, lalu diserahkan ke kurir pilihanmu. Nomor resi muncul di detail pesanan begitu paket dijemput kurir.' },
      { q: 'Bagaimana melacak paket?', a: 'Buka Pesanan Saya › Dikirim, lalu pilih pesanannya. Status pengiriman diperbarui otomatis dari kurir.' },
      { q: 'Paket sudah sampai, lalu apa?', a: 'Periksa isinya, lalu tekan Selesaikan Pesanan di detail pesanan. Setelah itu kamu bisa memberi penilaian dan mendapat Poin ZARQA.' },
    ],
  },
  {
    id: 'kebijakan', title: 'Pengembalian & Retur', faqs: [
      { q: 'Bagaimana mengajukan retur?', a: 'Setelah paket diterima, buka detail pesanan lalu pilih Ajukan retur dan tulis alasannya. Tim ZARQA meninjau pengajuanmu pada jam kerja.' },
      { q: 'Kapan dana dikembalikan?', a: 'Setelah retur disetujui dan barang kami terima serta periksa, pengembalian dana diproses sesuai keputusan tim ZARQA. Statusnya bisa dipantau di tab Retur.' },
    ],
  },
  {
    id: 'poin', title: 'Poin & Voucher', faqs: [
      { q: 'Bagaimana mendapat Poin ZARQA?', a: 'Poin masuk setiap pesanan selesai. Saldo dan riwayatnya ada di Saya › Poin ZARQA.' },
      { q: 'Bagaimana memakai poin dan voucher?', a: 'Di halaman checkout, pilih voucher lalu centang Pakai poin. Potongannya langsung terlihat di rincian pembayaran.' },
      { q: 'Apakah poin bisa hangus?', a: 'Bisa, jika akun lama tidak berbelanja. Gunakan poin di pesanan berikutnya agar tidak hangus.' },
    ],
  },
  {
    id: 'akun', title: 'Akun', faqs: [
      { q: 'Bagaimana menghapus akun?', a: 'Buka Saya › Pengaturan Akun › Hapus akun. Akun bisa dihapus kalau tidak ada lagi pesanan, retur, refund, atau pembayaran yang belum selesai, dan masa pengajuan retur sudah lewat.' },
      { q: 'Bagaimana mengubah alamat pengiriman?', a: 'Buka Saya › Alamat Saya untuk menambah atau mengubah alamat. Alamat utama dipilih otomatis saat checkout.' },
      { q: 'Bagaimana menanyakan pesanan ke ZARQA?', a: 'Buka detail pesanan, lalu tulis pertanyaanmu di bagian Pesan. Tim ZARQA membalas pada jam kerja.' },
    ],
  },
];

/** Shopee-style help centre: topics with short answers. */
export default function HelpPage() {
  return (
    <div className="min-h-full bg-neutral-100 pb-6">
      <div className="bg-accent px-4 py-6 text-white">
        <h1 className="text-xl font-semibold">Pusat Bantuan</h1>
        <p className="text-sm opacity-90">Hai, ada yang bisa kami bantu?</p>
      </div>
      <nav aria-label="Topik bantuan" className="flex gap-2 overflow-x-auto bg-white px-4 py-3">
        {TOPICS.map(topic => (
          <a key={topic.id} href={`#${topic.id}`} className="shrink-0 rounded-full border border-neutral-300 px-3 py-1 text-sm text-neutral-800">
            {topic.title}
          </a>
        ))}
      </nav>
      {TOPICS.map(topic => (
        <section key={topic.id} id={topic.id} aria-label={topic.title} className="mt-3 scroll-mt-20 bg-white">
          <h2 className="px-4 pt-4 text-base font-semibold text-neutral-900">{topic.title}</h2>
          <div className="divide-y divide-neutral-100">
            {topic.faqs.map(faq => (
              <details key={faq.q} className="group px-4 py-3">
                <summary className="cursor-pointer list-none text-sm font-medium text-neutral-900 marker:hidden">
                  <span className="flex items-center justify-between gap-2">{faq.q}<span aria-hidden className="text-neutral-400 transition group-open:rotate-180">⌄</span></span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
      <p className="p-4 text-center text-sm text-neutral-600">
        Masih butuh bantuan? Tanyakan lewat bagian Pesan di <Link href="/orders" className="font-medium text-accent underline">detail pesananmu</Link>.
      </p>
    </div>
  );
}

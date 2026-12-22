// Written help for the seller assistant. AI answers, when the owner allows them, use only these guides.
export interface HelpTopic { id: string; group: 'orders' | 'store' | 'promo' | 'money'; question: string; answer: string; href: string; action: string; keywords: string }

export const HELP_GROUPS = [
  { id: 'recommended', label: 'Direkomendasikan' },
  { id: 'orders', label: 'Pesanan' },
  { id: 'store', label: 'Kelola toko' },
  { id: 'promo', label: 'Promosi' },
  { id: 'money', label: 'Keuangan' },
] as const;

export const HELP_TOPICS: HelpTopic[] = [
  { id: 'atur-pengiriman', group: 'orders', question: 'Bagaimana cara mengatur pengiriman?', answer: 'Buka Pesanan, pilih tab Perlu Dikirim, lalu ketuk Atur Pengiriman pada pesanan yang sudah dibayar. ZARQA meminta kurir lewat Biteship dan nomor resi muncul setelah permintaan diterima.', href: '/seller/orders?tab=to_ship&sub=to_process', action: 'Buka pesanan', keywords: 'pickup jemput kurir kirim resi proses' },
  { id: 'cetak-resi', group: 'orders', question: 'Bagaimana cara mencetak resi?', answer: 'Resi bisa dicetak setelah kurir dipesan. Di tab Perlu Dikirim, pilih Sudah diproses, centang pesanannya, lalu ketuk Cetak Label. Satu kali cetak paling banyak 20 pesanan.', href: '/seller/orders?tab=to_ship&sub=processed', action: 'Buka pesanan siap cetak', keywords: 'label awb print thermal printer' },
  { id: 'gagal-kirim', group: 'orders', question: 'Paket gagal sampai ke pembeli, harus apa?', answer: 'Buka tab Gagal Kirim. Jika paket sudah kembali atau ditolak, rincian pesanan menyediakan pilihan kirim ulang atau batalkan. Pembatalan langsung memproses refund penuh.', href: '/seller/orders?tab=failed', action: 'Buka gagal kirim', keywords: 'kembali rts ditolak tertunda ulang' },
  { id: 'cod', group: 'orders', question: 'Bagaimana cara menerima pesanan COD?', answer: 'Pastikan COD aktif di akun Biteship, lalu owner menyalakannya di Pengaturan, Bayar di Tempat (COD). Pesanan COD langsung masuk Perlu Dikirim dan resinya bertanda COD dengan nominal tagihan. Uangnya dikumpulkan kurir dan dicairkan Biteship. Kalau paket ditolak, pilih kirim ulang atau batalkan di tab Gagal Kirim.', href: '/seller/settings/cod', action: 'Buka pengaturan COD', keywords: 'bayar tempat tunai cash kurir ditolak' },
  { id: 'proses-retur', group: 'orders', question: 'Bagaimana memproses pengajuan retur?', answer: 'Tinjau alasan pembeli, lalu setujui atau tolak. Setelah barang diterima, catat hasil pemeriksaan. Kalau sesuai, refund langsung diproses. Setelah itu catat keputusan stoknya.', href: '/seller/returns', action: 'Buka retur', keywords: 'pengembalian barang refund tukar' },
  { id: 'pesanan-batal', group: 'orders', question: 'Pesanan sudah dibayar lalu dibatalkan, dananya bagaimana?', answer: 'Refund diproses otomatis lewat Midtrans. Untuk virtual account dan minimarket, pembeli mengisi rekening lalu kamu transfer dan catat referensinya. Daftarnya ada di Dana perlu dikembalikan.', href: '/seller/orders?tab=cancelled&sub=refund', action: 'Lihat daftarnya', keywords: 'cancel refund uang kembali' },
  { id: 'tambah-produk', group: 'store', question: 'Bagaimana menambah produk?', answer: 'Buka Produk Saya lalu ketuk Tambah Produk Baru. Untuk banyak produk sekaligus, pakai Impor dan ekspor massal di bawah daftar produk.', href: '/seller/products', action: 'Buka produk', keywords: 'barang upload csv shopee impor katalog foto' },
  { id: 'pre-order', group: 'store', question: 'Bagaimana menjual dengan Pre-Order?', answer: 'Ubah produknya, buka Pre-Order, lalu isi lama pengiriman 3 sampai 30 hari sejak dibayar. Pembeli melihatnya sebelum membayar, dan pesanannya baru dihitung terlambat setelah masa itu lewat.', href: '/seller/products', action: 'Pilih produk', keywords: 'preorder po pesan dulu produksi dibuat' },
  { id: 'stok-menipis', group: 'store', question: 'Di mana melihat stok yang hampir habis?', answer: 'Laporan Stok menipis mengurutkan varian yang paling laku dan hampir habis. Batas jumlahnya bisa diubah di halaman itu.', href: '/seller/stock', action: 'Buka laporan stok', keywords: 'habis restock persediaan gudang' },
  { id: 'balas-cepat', group: 'store', question: 'Bagaimana membalas chat lebih cepat?', answer: 'Simpan jawaban yang sering dipakai sebagai template. Saat membalas, template yang paling cocok disarankan dari kebiasaan pemakaian toko.', href: '/seller/messages/templates', action: 'Kelola template', keywords: 'pesan template balasan otomatis' },
  { id: 'balasan-otomatis', group: 'store', question: 'Bagaimana mengatur balasan otomatis dan jam kerja chat?', answer: 'Buka Pengaturan chat. Tentukan hari dan jam kerja, lalu nyalakan balasan otomatis, balasan di luar jam kerja, atau pertanyaan umum yang langsung dijawab. Persentase chat dibalas hanya menghitung balasan staf dalam 12 jam.', href: '/seller/messages/settings', action: 'Buka pengaturan chat', keywords: 'chat tutup libur faq otomatis jam buka persentase' },
  { id: 'notifikasi-hp', group: 'store', question: 'Bagaimana supaya pesanan dan chat masuk ke notifikasi HP?', answer: 'Buka Notifikasi, lalu nyalakan Notifikasi di perangkat ini. Lakukan di setiap HP yang dipakai. Di iPhone, tambahkan dulu ZARQA ke Layar Utama lewat tombol Bagikan di Safari, lalu buka dari ikonnya.', href: '/seller/notifications', action: 'Buka notifikasi', keywords: 'push pemberitahuan bunyi iphone android pesanan masuk' },
  { id: 'bantuan-ai', group: 'store', question: 'Bagaimana memakai bantuan AI?', answer: 'Owner menyalakannya di Pengaturan chat. Setelah itu tombol Buat balasan AI muncul di chat yang menunggu dibalas. Konsepnya selalu kamu periksa dan kirim sendiri.', href: '/seller/messages/settings', action: 'Buka pengaturan chat', keywords: 'ai otomatis konsep balasan gemini' },
  { id: 'dekorasi', group: 'store', question: 'Bagaimana mengubah tampilan beranda toko?', answer: 'Di Dekorasi Toko, ubah judul, deskripsi, dan tombol utama, atau jadwalkan kampanye dengan gambar dan halaman promo sendiri pada waktu tertentu.', href: '/seller/storefront', action: 'Buka dekorasi toko', keywords: 'banner hero homepage kampanye' },
  { id: 'buat-voucher', group: 'promo', question: 'Bagaimana membuat voucher?', answer: 'Buka Voucher, pilih potongan harga barang atau ongkir, lalu tentukan kode, potongan, syarat, dan kuotanya. Voucher bisa berlaku untuk seluruh toko, produk tertentu, atau varian tertentu. Potongan dihitung ulang di server saat pembeli checkout.', href: '/seller/vouchers', action: 'Buka voucher', keywords: 'diskon kode potongan kupon' },
  { id: 'flash-sale', group: 'promo', question: 'Bagaimana membuat flash sale?', answer: 'Owner membuka Flash sale, memilih produk, lalu mengisi harga dan kuota untuk tiap varian. Varian yang dimatikan tetap dijual dengan harga biasa. Satu flash sale berlangsung paling lama 7 hari.', href: '/seller/flash-sale', action: 'Buka flash sale', keywords: 'promo diskon kilat hitung mundur' },
  { id: 'diskon-varian', group: 'promo', question: 'Bagaimana memberi diskon untuk varian tertentu?', answer: 'Buka Diskon toko, pilih produk, lalu isi harga promo pada varian yang ikut. Diskon mulai dan berakhir sendiri sesuai jadwal. Voucher juga bisa dibatasi ke produk atau varian tertentu.', href: '/seller/discounts', action: 'Buka diskon toko', keywords: 'variasi warna ukuran harga coret promo jadwal' },
  { id: 'sumber-pesanan', group: 'promo', question: 'Dari mana pembeli datang?', answer: 'Performa menunjukkan sumber kunjungan. Owner juga bisa melihat kanal, kampanye, dan voucher yang menghasilkan pesanan di Atribusi promosi.', href: '/seller/performance', action: 'Buka performa', keywords: 'trafik kunjungan utm iklan instagram tiktok' },
  { id: 'pencairan', group: 'money', question: 'Bagaimana dana penjualan dicairkan?', answer: 'Dana diterima dan dicairkan oleh Midtrans ke rekening yang terdaftar di sana. ZARQA mencatat penjualan, tetapi tidak menyimpan saldo dan tidak bisa menarik dana. Dana yang sudah masuk rekening bisa kamu catat di Pencairan dana.', href: '/seller/finance/payouts', action: 'Buka pencairan dana', keywords: 'pencairan dana cair withdraw tarik saldo rekening bank settlement' },
  { id: 'saldo-toko', group: 'money', question: 'Di mana melihat uang yang belum masuk rekening?', answer: 'Buka Saldo toko. Isi sekali sisa dana di Midtrans dan Biteship, lalu ZARQA menghitung pesanan, refund, dan pencairan sesudahnya jadi satu angka. Penarikannya tetap dari dashboard Midtrans dan Biteship ke rekening yang sama.', href: '/seller/finance/balance', action: 'Buka saldo toko', keywords: 'saldo dana tarik rekening cair midtrans biteship' },
  { id: 'jasa-kirim', group: 'orders', question: 'Bagaimana memilih kurir dan pengiriman instan?', answer: 'Owner membuka Jasa kirim lalu menyalakan layanan yang ditawarkan. Kurir instan seperti GoSend butuh titik lokasi di alamat gudang dan di alamat pembeli. Pesanan instan bisa dijeda kapan saja.', href: '/seller/settings/shipping', action: 'Buka jasa kirim', keywords: 'kurir ekspedisi instan same day gosend grab jeda' },
  { id: 'laporan-csv', group: 'money', question: 'Bagaimana mengunduh laporan penjualan?', answer: 'Buka Keuangan, pilih periodenya, lalu unduh CSV di bagian pesanan pada periode itu.', href: '/seller/finance', action: 'Buka keuangan', keywords: 'ekspor excel spreadsheet pajak laporan' },
];

const RECOMMENDED = ['atur-pengiriman', 'cetak-resi', 'buat-voucher', 'stok-menipis', 'proses-retur'];

export function helpForGroup(group: string) {
  return group === 'recommended' ? RECOMMENDED.map((id) => HELP_TOPICS.find((t) => t.id === id)!) : HELP_TOPICS.filter((t) => t.group === group);
}

// Topics that contain every meaningful word, or else the most words.
export function searchHelp(text: string, max = 4): HelpTopic[] {
  const skip = new Set(['yang', 'dan', 'cara', 'bagaimana', 'gimana', 'saya', 'untuk', 'atau', 'dari', 'apa', 'ada', 'bisa', 'mau']);
  const words = (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !skip.has(w));
  if (!words.length) return [];
  return HELP_TOPICS.map((topic) => {
    const title = topic.question.toLowerCase();
    const rest = `${topic.keywords} ${topic.answer}`.toLowerCase();
    return { topic, score: words.reduce((n, w) => n + (title.includes(w) ? 3 : 0) + (topic.keywords.includes(w) ? 2 : rest.includes(w) ? 1 : 0), 0) };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, max).map((r) => r.topic);
}

# Catatan pembuatan

## 22 Desember 2026: layar seller dan pembeli ala Shopee

- Seller: kerangka ponsel, beranda, pesanan, retur, chat, asisten, performa, keuangan, pemasaran, notifikasi, dekorasi toko, dan menu Saya.
- Pembeli: beranda, kategori, kartu produk, urutan dan filter katalog, halaman produk.
- Total keuangan dihitung dari dokumen pesanan pada periode itu (paling banyak 3.000), karena agregasi `sum()` di Firestore staging menolak kueri tanpa indeks gabungan.
- Tanda "lewat 24 jam" dulu tidak pernah muncul untuk Timestamp Firestore; sudah diperbaiki dan diuji.
- Butuh tujuh indeks Firestore baru. Pasang indeks dan tunggu READY sebelum web dirilis.

Diperiksa di emulator dengan data uji pada lebar 390 dan 1280 px sebagai owner, dan pada 390 px sebagai staf pemasaran. Emulator tidak memeriksa indeks, jadi kueri pesanan dan notifikasi baru perlu diuji lagi di staging. Perpindahan otomatis banner dipastikan terpanggil tiap 5 detik, tetapi animasinya belum dilihat langsung.

## 22 Desember 2026: foto chat, Top Picks, catatan pencairan

- Foto chat: satu JPEG per pesan, dikecilkan di perangkat (paling panjang 1.600 px, data lokasi hilang), disimpan di `chat_photos/{pembeli}/{pesanan}/{pesan}.jpg`. Aturan Storage membatasi akses ke pembeli itu dan staf chat; foto tidak bisa ditimpa atau dihapus dari klien.
- Top Picks: sampai 8 produk pilihan di setiap halaman produk, diatur di Dekorasi toko.
- Pencairan dana: catatan manual dari mutasi rekening. Catatan tidak bisa diubah atau dihapus, hanya dibatalkan sekali dan tetap terlihat.
- Butuh Firestore Rules dan Storage Rules baru di staging sebelum web dirilis. Tidak ada indeks atau Functions baru.

Diperiksa di emulator pada lebar 390 px sebagai owner dan pembeli. Belum diperiksa di staging atau dengan foto dari kamera HP.

## 22 Desember 2026: produk seller dan Pre-Order

- Daftar produk: tab Tampil, Habis, Diarsipkan dengan jumlah, saringan cepat, urutan, pencarian, kartu dengan foto dan satu saran dari data produk itu. Tombol Boost dan Bump diganti Flash Sale dan Top Pick.
- Form produk: foto dan video diunggah dari HP, kategori, 21 atribut, variasi warna dan ukuran dengan ubah massal, tabel ukuran, berat per ukuran, minimal dan maksimal pembelian.
- Pre-Order: 3 sampai 30 hari per produk. Checkout menyalin masa itu ke pesanan; pesanan campur memakai masa terlama. Batas kirim dan hitungan terlambat mengikutinya.
- Belum dibuat: jadwal tayang, kondisi barang, dimensi paket, asuransi, GTIN, foto 3:4.
- Butuh Firestore Rules dan Functions baru sebelum web dirilis. Tidak ada indeks baru.

Diperiksa di emulator pada lebar 390 px dan desktop sebagai owner. Checkout Pre-Order diuji lewat tes otomatis. Belum diperiksa di staging atau dengan kamera HP.

## 22 Desember 2026: voucher ongkir, jadwal tayang, chat toko, biaya, halaman promo

- Voucher ongkir: memotong ongkir dan bisa digabung dengan satu voucher barang. Checkout memilih yang paling hemat sampai pembeli memilih sendiri; server menghitung ulang keduanya.
- Ukuran paket: panjang, lebar, tinggi per produk (1 sampai 200 cm, opsional), ikut dikirim ke Biteship untuk ongkir dan pickup.
- Jadwal tayang: produk disimpan tersembunyi lalu ditampilkan oleh scheduler 15 menit yang sudah ada.
- Chat toko: pembeli bisa bertanya sebelum membeli dari halaman produk, lengkap dengan kartu produknya. Satu ruang per pembeli di `zarqa_shop_chats`.
- Refund dan biaya: catatan manual untuk refund, biaya Midtrans, ongkir ke kurir, dan biaya lain. Catatan hanya bisa dibatalkan sekali. ZARQA tidak mengirim uang.
- Kampanye: gambar sendiri dan halaman `/promo/{id}` berisi cerita dan sampai 12 produk.
- Butuh Firestore Rules dan Functions baru sebelum web dirilis. Ada satu Function baru (`on_shop_message_created`, total 45), jadi workflow rekonsiliasi invoker juga perlu dijalankan. Tidak ada indeks baru.
- Belum dibuat: kondisi barang, kategori bertingkat, indeks pencarian, notifikasi push.

Diperiksa di emulator pada lebar 390 px sebagai pembeli dan owner. Tarif ongkir di checkout memakai jawaban tiruan lokal dan trigger chat dijalankan lewat skrip, karena emulator Functions tidak menyala. Pembuatan pesanan, tarif Biteship asli, dan staging belum diperiksa.

## Retur dan refund otomatis (22 Desember 2026)

- Pembeli memilih alasan, barang, dan foto; melihat perkiraan refund, batas pengajuan, dan status refund. Untuk VA dan minimarket pembeli mengisi rekening.
- Refund jalan lewat Midtrans setelah barang dinyatakan sesuai, klaim tanpa kirim balik disetujui, atau kiriman gagal dibatalkan. Status transaksi dibaca dulu dan `refund_key` yang sama dipakai ulang, jadi jawaban yang hilang tidak membayar dua kali. Dicoba ulang tiap jam, setelah tiga hari diserahkan ke staf.
- Otomatis: pesanan selesai setelah batas retur, pengajuan disetujui dan barang dianggap sesuai kalau toko diam, poin ditarik, refund retur tercatat di keuangan, stok kembali kalau kurir belum pernah mengambil paket.
- "Kurir belum tersedia" sekarang punya pilihan kirim ulang atau refund.
- Belum ada: tawar-menawar refund, banding, dan resi retur otomatis.

Diperiksa di emulator pada lebar 390 px sebagai pembeli dan owner. Refund ke Midtrans Sandbox, foto dari iPhone, dan alur Functions penuh di staging belum diperiksa. Rilis butuh indeks, Rules (Firestore dan Storage), Functions, lalu web; tidak ada Function baru.

## COD, bayar di tempat (22 Desember 2026)

- Mati sampai owner menyalakannya di Pengaturan. Batas nilai, biaya pembeli, dan jeda pembeli bisa diatur.
- Checkout menandai ekspedisi yang bisa COD dan menjelaskan kalau COD tidak bisa dipilih. Server memeriksa ulang semuanya, lalu pesanan langsung masuk Perlu Dikirim.
- `payment.status` baru: `cod`. Saat paket diterima menjadi `paid`; saat batal menjadi `failed`. Penjualan dihitung mulai paket diterima.
- Pembeli dan toko bisa membatalkan sebelum pengiriman diatur. Paket yang kembali: kirim ulang atau batalkan, tanpa refund.
- Resi menampilkan tanda COD dan nominal. Keuangan memisahkan uang yang dicairkan Biteship. Refund retur COD lewat transfer manual.

Diperiksa di emulator pada lebar 390 px sebagai pembeli dan owner; tarif dan jawaban checkout di layar memakai tiruan lokal. COD asli lewat Biteship, biaya dan pencairannya, serta staging belum diperiksa. Rilis butuh satu indeks baru, Firestore Rules, Functions, lalu web; tidak ada Function baru.

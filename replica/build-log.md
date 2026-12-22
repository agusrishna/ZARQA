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

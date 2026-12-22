# Catatan pembuatan

## 22 Desember 2026: layar seller dan pembeli ala Shopee

- Seller: kerangka ponsel, beranda, pesanan, retur, chat, asisten, performa, keuangan, pemasaran, notifikasi, dekorasi toko, dan menu Saya.
- Pembeli: beranda, kategori, kartu produk, urutan dan filter katalog, halaman produk.
- Total keuangan dihitung dari dokumen pesanan pada periode itu (paling banyak 3.000), karena agregasi `sum()` di Firestore staging menolak kueri tanpa indeks gabungan.
- Tanda "lewat 24 jam" dulu tidak pernah muncul untuk Timestamp Firestore; sudah diperbaiki dan diuji.
- Butuh tujuh indeks Firestore baru. Pasang indeks dan tunggu READY sebelum web dirilis.

Diperiksa di emulator dengan data uji pada lebar 390 dan 1280 px sebagai owner, dan pada 390 px sebagai staf pemasaran. Emulator tidak memeriksa indeks, jadi kueri pesanan dan notifikasi baru perlu diuji lagi di staging. Perpindahan otomatis banner dipastikan terpanggil tiap 5 detik, tetapi animasinya belum dilihat langsung.

# Peta referensi screenshot pembeli dan seller

Sumber: dua ZIP yang diberikan pemilik pada 18 Desember 2026. Berkas asli tetap di attachment percakapan dan **tidak disalin ke repo atau aplikasi** karena memuat identitas pelanggan serta aset merek lain. Urutan di bawah mengikuti urutan file dalam tiap ZIP. Ini inventaris hal yang terlihat, bukan bukti perilaku di balik setiap tombol.

## Pembeli: 10 cuplikan situs EIGER Adventure

| ID | Yang terlihat | Padanan ZARQA | Status saat pemetaan |
| --- | --- | --- | --- |
| B-R01 | Header, pencarian, keranjang, banner, kategori, logo merek, flash sale | Header responsif, hero, kategori, koleksi produk | Sebagian; banner promo bertenggat belum ada |
| B-R02 | Klub anggota, poin, voucher, manfaat transaksi | Program loyalitas ZARQA dengan aturan owner | Belum; tidak mengiklankan poin yang belum berlaku |
| B-R03 | Produk pilihan, aktivitas, koleksi terbaru | Koleksi terbaru dan produk populer dari katalog | Sebagian; aktivitas/konten editorial belum dapat dikelola |
| B-R04 | Menu kategori, masuk/daftar, notifikasi | Kategori, akun, notifikasi ZARQA | Sebagian; menu bertingkat belum ada |
| B-R05 | Footer bantuan, toko, kontak, sosial, legal | Tautan akun, kategori, pelacakan | Sebagian; halaman kebijakan dan bantuan belum lengkap |
| B-R06 | Merek, promo, kategori gambar | Kategori dan kampanye ZARQA sendiri | Sebagian; promo bertenggat belum ada |
| B-R07 | Koleksi pilihan dan blog | Koleksi terbaru dan konten editorial orisinal | Sebagian; blog belum ada |
| B-R08 | Produk terlaris dan banner rekomendasi | Produk populer dan tautan pencarian | Sebagian; rekomendasi personal belum ada |
| B-R09 | Cerita merek, manfaat, langganan kabar | Nilai layanan ZARQA dan footer | Sebagian; langganan email berbasis izin belum ada |
| B-R10 | Tampilan awal mobile saat dimuat | Beranda mobile dan keadaan loading/error | Sebagian; audit visual lintas perangkat diperlukan |

Seluruh cuplikan pembeli memperlihatkan bagian beranda EIGER, bukan detail produk, keranjang, checkout, atau purnajual. Alur transaksi tetap mengikuti [recon](recon.md) ZARQA dan grandplan yang sudah ada. Struktur informasi dan manfaat yang baik dapat digabung; logo, warna oranye, foto, tulisan, dan promosi EIGER tidak dipakai.

## Seller: 18 cuplikan Shopee Seller toko ZARQA

| ID | Yang terlihat | Padanan ZARQA | Status saat pemetaan |
| --- | --- | --- | --- |
| S-R01 | Riwayat transaksi | Daftar order lunas dan rekonsiliasi | Sebagian; ledger kas/settlement belum lengkap |
| S-R02 | My Finance, saldo, pencairan, KYC, produk keuangan | Ringkasan pendapatan dan status provider | Sebagian; saldo/dompet/pinjaman Shopee tidak tersedia |
| S-R03 | My Income, menunggu rilis dan rilis | Pendapatan terbayar, refund, settlement | Sebagian; settlement provider belum direkonsiliasi penuh |
| S-R04 | Pusat notifikasi seller per jenis | Antrean tugas dan pesan ZARQA | Belum ada inbox notifikasi seller khusus |
| S-R05 | Pembatalan, retur, pengiriman balik | Daftar retur/pembatalan dengan status dan detail | Sebagian; refund aktual masih manual |
| S-R06 | Validasi retur, refund/dispute, bukti | Review retur, keputusan owner, lampiran | Sebagian; dispute provider dan bukti lengkap belum ada |
| S-R07 | Permintaan pembatalan | Antrean pembatalan seller | Sebagian |
| S-R08 | Order selesai dan penilaian | Tab selesai, detail, ulasan | Sebagian |
| S-R09 | Order dalam pengiriman | Tab dikirim, pelacakan, kontak pembeli | Sebagian |
| S-R10 | Performa produk, pengunjung, keranjang, konversi | Agregasi produk dan funnel ZARQA | Belum; jangan tampilkan angka kunjungan rekaan |
| S-R11 | Sumber penjualan per kanal dan produk | Atribusi kampanye internal | Belum; kanal Shopee tidak dipindahkan |
| S-R12 | Penjualan, order, pembeli, konversi, grafik | Agregasi tujuh hari dan rincian keuangan | Sebagian; trafik/konversi belum diukur |
| S-R13 | Profil toko, kesehatan akun, keuangan, pengaturan | Menu seller berdasarkan role | Sebagian; kesehatan akun khusus Shopee tidak tersedia |
| S-R14 | Marketing Centre dan alat promosi | Pusat pemasaran, voucher, katalog, beranda | Sebagian; live/affiliate/ads Shopee tidak tersedia |
| S-R15 | Asisten penjual | Bantuan operasional berbasis dokumentasi ZARQA | Belum; chatbot tidak boleh mengarang status order |
| S-R16 | Daftar chat pembeli | Pesan per pesanan dan kotak masuk staf | Sebagian; belum realtime umum |
| S-R17 | Beranda seller dan promosi Shopee | Dashboard tugas ZARQA | Sebagian; iklan dan pengumuman Shopee dikecualikan |
| S-R18 | Beranda seller: order, retur, ulasan, iklan | Dashboard tugas, promosi dan performa | Sebagian; angka harus berasal dari data ZARQA |

Screenshot seller berasal dari aplikasi ponsel; target ZARQA adalah web responsif. Padanan yang tidak mempunyai layanan sah atau model bisnis ZARQA ditandai tidak tersedia. UI tidak menampilkan tombol yang tidak dapat menyelesaikan tugasnya.

## Bukti penerimaan per irisan

1. Owner mengubah hero lewat `/seller/storefront`; pembeli melihat teks baru di `/` setelah muat ulang. Buyer atau klaim `role=owner` aplikasi lain tidak dapat menulisnya.
2. Beranda di 390, 768, dan 1440 px memuat kategori, koleksi baru, produk populer, detail layanan, dan tautan aktif. Istilah, status, dan aksi sama di semua ukuran; hanya susunannya yang berubah. Tidak ada aset dari ZIP di hasil build.
3. Staf membuka antrean order berbentuk kartu dari navigasi seller ponsel/tablet; pada desktop data yang sama tampil sebagai tabel. Owner membuka pemasaran, performa, dan rincian keuangan sesuai haknya.
4. Performa hanya menghitung dokumen `daily_stats` untuk tujuh tanggal UTC dan lima produk terlaris dari katalog, maksimal tujuh pembacaan agregasi harian dan satu query lima produk per buka. Tampilan tidak menyebut kunjungan atau konversi sebagai angka sebelum pengukuran ada.
5. Setiap fitur sisanya mengikuti matriks [features.csv](features.csv) dan dinilai `partial` sampai keadaan gagal, izin, dan alur mobile terbukti.

# ZARQA Fashion • Grandplan 2 · Go-Live

**Grandplan 2 · Go-Live** membawa toko yang sudah lulus uji staging ke produksi: pembeli nyata, uang nyata, dan paket nyata. Grandplan ini melanjutkan [Grandplan 1 · Foundation](GRANDPLAN.md). Status rilis tetap dicatat di [RELEASE_STATUS.md](RELEASE_STATUS.md).

Status dokumen: usulan, disusun 22 Desember 2026 dari kode dan catatan rilis pada `0836261`. Angka target di bawah adalah usulan awal sampai pemilik menyetujuinya.

**Selesai ketika** tahap 0–5 lulus: pesanan nyata berjalan dari pembayaran sampai diterima, satu refund nyata tuntas, stok dan uangnya cocok, dan toko dibuka untuk umum.

## Batas dengan Grandplan 1

Grandplan 1 berakhir di staging. Peluncuran terbatas, yang sebelumnya menjadi bagian tahap 5 Foundation, pindah ke sini karena membutuhkan produksi. Selama Grandplan 2, pekerjaan baru hanya diterima bila menutup syarat lulus di bawah atau memperbaiki bug. Fitur lain masuk ke Grandplan 3–5.

## Kondisi awal

| Area | Yang ditemukan | Akibat |
|---|---|---|
| Target deploy | `firebase.json` tidak menyebut database maupun bucket, jadi memakai bawaan project `zarqa-erp-system` yang juga dipakai aplikasi lain | Deploy produksi dengan konfigurasi ini berisiko mengganti Rules aplikasi lain. **Jangan dijalankan** sebelum tahap 1 lulus |
| Jalur rilis | Workflow deploy yang ada hanya untuk staging | Produksi belum punya jalur rilis dan rollback dari CI |
| Kunci provider | Secret `ZARQA_PRODUCTION_*` sudah ada, tetapi kode produksi membaca nama tanpa awalan itu dan secret belum diikat | Pembayaran dan kurir live belum bisa berjalan |
| Gudang | `functions/shared/config.py` punya ID area asal bawaan bila konfigurasi kosong; staging sudah menolak kondisi itu | Ongkir live bisa dihitung dari lokasi yang salah tanpa peringatan |
| Halaman legal | Belum ada halaman kebijakan privasi atau syarat dan ketentuan; `/bantuan` hanya memuat retur | Belum layak menerima data pembeli umum |
| Akun | Belum ada alur hapus akun | Permintaan penghapusan data belum bisa dilayani |
| Mesin pencari dan tautan | Belum ada sitemap, robots, atau gambar pratinjau tautan | Toko sulit ditemukan dan tautannya kurang meyakinkan |
| Pemulihan | Belum ada rencana backup Firestore yang tertulis; alert baru berupa definisi untuk staging | Kehilangan data atau galat bisa terlambat diketahui |
| Refund | Transfer dana dikerjakan manual, sistem mencatat keputusannya | Bisa dipakai saat peluncuran bila prosedur dan penanggung jawabnya jelas |

## Tahapan dan syarat lulus

Tahap 2 dan 3 boleh berjalan bersamaan setelah tahap 1 dimulai. Tahap lain berurutan.

| Tahap | Hasil kerja | Syarat lulus |
|---|---|---|
| 0 • Tutup Foundation | Selesaikan gate staging | Semua butir tahap 0 di bawah punya bukti |
| 1 • Rumah produksi | Resource, jalur rilis, backup, dan alert produksi | Rilis dan rollback terbukti dari CI, restore backup berhasil, aplikasi lain tidak berubah |
| 2 • Konten dan legal | Katalog nyata, halaman legal, domain | Produk peluncuran lengkap dan halaman legal disetujui pemilik |
| 3 • Operasi toko | Prosedur gudang, chat, refund, dan stok | Tim menjalankan satu hari simulasi tanpa bantuan developer |
| 4 • Peluncuran terbatas | Pesanan nyata dari lingkaran kecil | Semua transaksi cocok dan tidak ada bug kritis terbuka |
| 5 • Buka umum | Toko dibuka dan dipantau | 14 hari berjalan dalam batas ukuran keberhasilan |

### Tahap 0 • Tutup Foundation

- [ ] VA, QRIS, dan e-wallet diterima Midtrans Sandbox. Uji pemilik terakhir yang tercatat masih ditolak 403; dugaan penyebabnya izin tulis Core API pada server key.
- [ ] Webhook Biteship testing dan ID area gudang terkonfirmasi lewat provider.
- [ ] Satu pesanan sandbox lengkap: checkout, bayar, pickup, resi, diterima, ulasan.
- [ ] Jalur gagal: pembayaran kedaluwarsa, pembatalan, paket kembali, dan retur dengan keputusan stok.
- [ ] Setiap peran staf membuka layar Seller Center dengan akun staging, dan akses di luar perannya ditolak.
- [ ] Pembayaran dapat dilanjutkan setelah browser ditutup di ponsel nyata.
- [ ] Alert staging terpasang dan satu alert percobaan sampai ke pemilik.

### Tahap 1 • Rumah produksi

**Rekomendasi: project Firebase khusus untuk produksi ZARQA.** Di project bersama, Auth dan App Check ikut dipakai aplikasi lain, dan sebagian izin CI berlaku untuk seluruh project. Project terpisah menghilangkan risiko itu. Konsekuensinya, billing perlu diatur sendiri dan sambungan ke ERP di Grandplan 3 harus lewat API. Bila pemilik tetap memilih `zarqa-erp-system`, pakai database dan bucket bernama khusus, bukan bawaan.

- [ ] Pemilik memilih project produksi; keputusan dicatat di dokumen ini.
- [ ] Konfigurasi deploy menyebut database dan bucket secara eksplisit, dan preflight menolak target lain.
- [ ] Guard build web dan Functions untuk produksi gagal bila kunci sandbox, emulator, atau resource staging terpasang.
- [ ] Fungsi produksi gagal start bila data gudang kosong; ID area bawaan dihapus.
- [ ] Secret live diikat hanya ke runtime ZARQA. Pemilik memasukkan nilainya sendiri.
- [ ] Workflow produksi butuh persetujuan pemilik pada GitHub environment, dengan urutan indeks, Rules, Functions, lalu web.
- [ ] Backup Firestore terjadwal aktif dan satu restore ke database percobaan berhasil.
- [ ] Alert produksi: galat Functions dan web, webhook gagal, job terjadwal gagal, serta batas biaya.
- [ ] Akun owner diverifikasi dan akses seller berfungsi sesuai [gate klaim staf](RELEASE_STATUS.md#gate-sebelum-deploy-transaksi-dan-web).

### Tahap 2 • Konten dan legal

- [ ] Pemilik menetapkan daftar produk peluncuran. Setiap produk punya foto nyata per warna, tabel ukuran dalam cm, detail bahan, berat, HPP, dan stok hasil hitung.
- [ ] Tidak ada produk, pesanan, atau ulasan percobaan di produksi. Ulasan hanya dari pembeli terverifikasi.
- [ ] Kebijakan privasi, syarat dan ketentuan, serta kebijakan retur dan refund tayang, dengan identitas usaha dan kontak yang benar.
- [ ] Pembeli dapat meminta hapus akun. Data pesanan yang wajib disimpan dijelaskan di kebijakan privasi.
- [ ] Kewajiban UU PDP dan pendaftaran PSE dikonfirmasi pemilik kepada profesional.
- [ ] Domain aktif dengan HTTPS, satu alamat utama, dan alamat Seller Center terpisah. Domain masuk ke daftar resmi Auth, App Check, dan Midtrans.
- [ ] Judul, deskripsi, gambar pratinjau, favicon, sitemap, dan robots memakai identitas ZARQA; staging tidak terindeks.

### Tahap 3 • Operasi toko

- [ ] **Stok khusus web.** Sebelum sinkronisasi kanal ada, sisihkan stok fisik untuk toko web. Jangan memasukkan stok yang juga dijual di marketplace.
- [ ] Prosedur singkat untuk pesanan masuk, kemas, pickup, paket gagal, retur, dan stok opname.
- [ ] Prosedur refund: siapa menyetujui, siapa mentransfer, batas waktu, dan bukti yang dicatat.
- [ ] Jam layanan, penanggung jawab chat, dan batas waktu balasan ditetapkan.
- [ ] Rekonsiliasi harian: pesanan lunas, dana Midtrans, biaya kurir, dan refund.
- [ ] Prosedur darurat: cara menghentikan checkout sambil tetap menerima webhook, siapa dihubungi, dan cara rollback.

### Tahap 4 • Peluncuran terbatas

1. Pemilik memberi persetujuan tertulis untuk membuka pembayaran live.
2. Pemilik membuat satu pesanan kecil dengan uang sendiri, menerimanya, lalu menguji refund.
3. Uji setiap metode bayar yang akan ditampilkan. Sembunyikan metode yang belum terbukti.
4. Undang pembeli terpilih. Usulan target: 20 pesanan selesai dari sedikitnya 10 pembeli.
5. Cocokkan setiap pesanan dengan catatan stok, Midtrans, dan kurir.

Hentikan checkout bila ada pembayaran ganda, stok negatif, pickup ganda, atau data pembeli terlihat oleh orang lain. Buka lagi setelah penyebabnya diperbaiki dan data terdampak direkonsiliasi.

### Tahap 5 • Buka umum

- [ ] Pemilik menyetujui pembukaan berdasarkan hasil tahap 4.
- [ ] Tautan toko dipasang di kanal milik ZARQA. Iklan berbayar menunggu Grandplan 4.
- [ ] Pesanan, galat, biaya, dan chat ditinjau setiap hari selama 14 hari.
- [ ] Baseline kunjungan, konversi, kecepatan, dan biaya per pesanan dicatat untuk Grandplan 3 dan 4.

## Ukuran keberhasilan

| Ukuran | Target usulan |
|---|---|
| Pembayaran ganda, stok negatif, pickup ganda | 0 |
| Selisih pesanan lunas dengan catatan Midtrans | 0 setelah rekonsiliasi harian |
| Pesanan lunas diserahkan ke kurir sesuai janji toko | ≥ 95%; Pre-Order dihitung terpisah |
| Bug yang menghalangi belanja atau membocorkan data | 0 terbuka |
| Core Web Vitals p75 di ponsel | LCP ≤ 2,5 detik, INP ≤ 200 ms, CLS ≤ 0,1 |
| Rollback web | Selesai ≤ 15 menit |

Bila kunjungan masih sedikit, laporkan jumlah sampelnya dan jangan menyimpulkan dari p75.

## Keputusan pemilik

| Keputusan | Dibutuhkan sebelum | Rekomendasi |
|---|---|---|
| Project produksi khusus atau bersama | Tahap 1 | Project khusus |
| Domain toko dan Seller Center | Tahap 2 | Satu domain utama, seller di subdomain |
| Produk peluncuran dan jatah stok web | Tahap 2 | Mulai sedikit, dengan foto dan ukuran lengkap |
| Kebijakan retur, refund, dan biaya kirim balik | Tahap 2 | Samakan isi halaman dengan prosedur tim |
| Metode bayar saat buka | Tahap 4 | Hanya metode yang lulus uji live |

Pembelian domain, pengisian kunci, persetujuan legal, dan transaksi live dilakukan pemilik. Setiap deploy produksi membutuhkan persetujuan pemilik.

## Setelah Go-Live

Bagian ini adalah arah. Masing-masing akan ditulis sebagai dokumen sendiri setelah grandplan sebelumnya selesai.

| Grandplan | Tujuan | Isi utama | Selesai ketika |
|---|---|---|---|
| **3 · Omnichannel** | Satu stok untuk semua kanal | Sambungan ke ERP, pesanan dan stok Shopee serta TikTok Shop lewat API resmi, pemetaan SKU, laba per pesanan | Potongan terakhir tidak dapat terjual dua kali di dua kanal, dan pencairan cocok per pesanan |
| **4 · Growth** | Pembeli datang dan kembali | SEO, iklan, push/email/WhatsApp berizin, ulasan foto, membership, eksperimen konversi | Biaya mendapat pembeli dan pembelian ulang terukur serta sesuai batas margin |
| **5 · AI & Scale** | Volume naik tanpa menambah beban staf sebanding | Draf balasan chat dengan API AI pilihan pemilik, prediksi stok dan produksi, mesin pencari, multi-gudang, Rust bila pengukuran mendukung | Pesanan per staf naik tanpa menurunkan ketepatan kirim |

Omnichannel mendahului Growth supaya tambahan trafik tidak memperbesar risiko oversell. Tahap 6 Optimasi dari Foundation dilanjutkan di Grandplan 4.

Grandplan 3 dimulai dengan membaca ERP yang sudah ada, menetapkan satu sumber stok, dan integrasi baca-saja. Menulis stok ke toko live dimulai dari satu SKU di satu toko dengan persetujuan pemilik.

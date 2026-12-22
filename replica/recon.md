# ZARQA: pemetaan pengalaman Shopee dan Seller Centre

Tanggal: 18 Desember 2026. Platform: web pembeli dan web Seller Center. Cakupan: **satu toko ZARQA**, bukan marketplace banyak penjual. Tujuan: meniru kelengkapan pekerjaan dan kemudahan alur, dengan merek, konten, warna, data, serta aturan bisnis ZARQA sendiri.

Metode: `replica-recon` dari [replica-skill](https://github.com/Jakeschincariol/replica-skill) commit `77c9436fb3d18c3d58169efb8caf4fe906b0dc51`. Pemetaan awal memakai dokumentasi publik dan kode ZARQA. Pemilik kemudian memberikan 10 screenshot beranda pembeli EIGER dan 18 screenshot Shopee Seller toko ZARQA. [Peta screenshot](screenshot-map.md) mencatat apa yang terlihat; interaksi di balik tombol tetap **perlu observasi**, bukan dianggap terverifikasi.

## Sumber

| ID | Sumber | Bukti yang dipakai |
| --- | --- | --- |
| P1 | [Shopee Seller Centre di Google Play](https://play.google.com/store/apps/details?hl=id&id=com.shopee.shopeeseller) | Produk, pesanan, chat, performa, promosi sebagai lima kelompok utama |
| P2 | [Panduan Bisnis Saya](https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/a91c27acb4b801fcc1130bee39d246e2/Bisnis%20Saya.pdf) | Dashboard, menu operasi, metrik toko |
| P3 | [Panduan Pengelolaan Pembeli](https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/1dde128a7417b753403c687aced708b6/Fitur%20Pengelolaan%20Pembeli.pdf) | Rincian pembeli dan grup broadcast |
| P4 | [Panduan Mass Upload](https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/002b8e90aa8f1d3332813c2be7212744/Fitur%20Mass%20Upload.pdf) | Impor katalog massal |
| P5 | [Panduan promosi toko](https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/15504c403610cf5ae2adaec0ea0bc82e/Berjualan%20di%20Shopee.pdf) | Voucher, promo toko, paket diskon, produk pilihan, iklan; beberapa layar berasal dari panduan lama dan perlu verifikasi ulang |
| P6 | [Grandplan ZARQA](../docs/GRANDPLAN.md) dan rute dalam `app/` | Alur pembeli, pilihan teknologi, implementasi yang sudah tersedia |

## Putaran utama

Pembeli menemukan produk → memilih varian → membayar → memantau kiriman → meminta bantuan/retur atau memberi ulasan. Seller menerima order → memvalidasi pembayaran → menyiapkan dan mengirim → menangani masalah → mengukur hasil → memperbarui katalog dan promosi.

## Inventaris layar

Kolom “status ZARQA” adalah pembacaan kode hingga commit `fd62665` di `main`; PR #15 untuk tindak lanjut kiriman masih terbuka saat pembaruan.

| ID | Layar / tujuan | Status ZARQA | Keadaan yang harus diuji |
| --- | --- | --- | --- |
| B01 | Beranda dan navigasi kampanye | Ada sebagian | kosong, banner kedaluwarsa, mobile |
| B02 | Kategori dan filter | Ada sebagian | tanpa hasil, stok habis, URL kembali |
| B03 | Cari dan urutkan | Ada sebagian | salah ketik, tanpa hasil, halaman lanjut |
| B04 | Detail produk, media, varian | Ada sebagian | varian habis, media gagal, panduan ukuran kosong |
| B05 | Keranjang | Ada | stok/harga berubah, item tidak aktif |
| B06 | Checkout, alamat, ongkir, voucher | Ada sebagian | tarif habis, voucher gagal, retry |
| B07 | Pembayaran dan pemulihan | Ada sebagian | timeout, tab tertutup, callback hilang |
| B08 | Daftar dan detail pesanan | Ada sebagian | belum bayar, dikirim, batal, retur |
| B09 | Retur dan ulasan | Ada sebagian | batas waktu, bukti gagal, satu ulasan per item |
| B10 | Profil, alamat, wishlist, voucher | Ada sebagian | belum login, alamat tidak valid, voucher habis |
| B11 | Chat dan pusat bantuan pembeli | Belum ada | percakapan kosong, balasan lambat, eskalasi |
| B12 | Notifikasi | Belum ada | belum dibaca, izin ditolak, duplikat |
| S01 | Dashboard tugas dan metrik toko | Ada sebagian | hari tanpa transaksi, data terlambat, akses staf |
| S02 | Antrean dan filter pesanan | Ada sebagian | SLA lewat, banyak order, filter tersimpan |
| S03 | Detail pesanan dan tindakan | Ada sebagian | pembayaran ambigu, pickup gagal, role terbatas |
| S04 | Pengiriman massal dan cetak label | Ada sebagian | hasil per order, cetak ulang, retry |
| S05 | Pembatalan, retur, refund | Ada sebagian | barang kembali, refund menunggu, bukti |
| S06 | Katalog produk dan editor SKU | Ada sebagian | SKU duplikat, gambar gagal, varian habis |
| S07 | Impor/ekspor katalog massal | Belum ada | pratinjau, baris gagal, ulang aman |
| S08 | Voucher dan promosi toko | Ada sebagian | kuota, batas waktu, margin negatif |
| S09 | Bundel, flash sale, kampanye | Belum ada | tabrakan promo, stok terpesan |
| S10 | Iklan dan atribusi internal | Belum ada | batas anggaran, data terlambat |
| S11 | Chat, rincian pembeli, broadcast | Belum ada | izin, opt out, spam, pesan gagal |
| S12 | Keuangan, pendapatan, refund, biaya | Ada sebagian | rekonsiliasi, selisih settlement |
| S13 | Analitik penjualan dan konversi | Ada sebagian | zona waktu, data kosong, privasi |
| S14 | Pengaturan toko, gudang, kurir, staf | Ada sebagian | role salah, lokasi nonaktif, audit |

Rute Shopee asli dan seluruh keadaan layar belum diverifikasi lewat akun. ID di atas adalah layar **ZARQA yang direncanakan**, bukan klaim rute atau tata letak Shopee identik.

## Alur prioritas

| ID | Alur | Layar | Kegagalan penting |
| --- | --- | --- | --- |
| F01 | Temukan produk lalu beli sekarang | B01 → B03/B02 → B04 → B06 → B07 → B08 | varian habis, total berubah |
| F02 | Pilih beberapa item lalu checkout | B04 → B05 → B06 → B07 → B08 | satu item berubah, voucher tidak cocok |
| F03 | Seller penuhi order | S01 → S02 → S03 → S04 → B08 | webhook terlambat, pickup ganda |
| F04 | Seller buat produk dengan varian | S06 → B04 | SKU duplikat, foto gagal |
| F05 | Seller impor katalog | S07 → S06 | baris gagal tidak menggandakan baris sukses |
| F06 | Seller buat promosi | S08/S09 → B01/B06 | potongan bertumpuk, kuota habis |
| F07 | Pembeli bertanya, seller menjawab | B11 ↔ S11 | pemberitahuan hilang, data pribadi |
| F08 | Pembeli mengajukan retur | B08/B09 → S05 → S12 | barang belum diterima, refund ganda |
| F09 | Owner cocokkan pembayaran | S01 → S12 → S03 | provider tidak tersedia, status berbeda |
| F10 | Owner mengukur bisnis | S13 → S06/S08 | atribusi keliru, data tertunda |

Jumlah klik alur Shopee belum dihitung karena belum ada observasi akun; ukur dalam sesi observasi yang sah sebelum menetapkan target interaksi ZARQA.

## Komponen berulang

Navigasi pembeli; navigasi seller berbasis role; pencarian dan filter; kartu produk; pemilih varian; tabel dengan pagination; badge status; timeline pesanan; rincian biaya; editor media; form promo; pilihan tanggal; dialog konfirmasi; toast; keadaan kosong/loading/error; daftar chat; grafik. Setiap komponen perlu keadaan keyboard, layar kecil, data terlambat, dan izin ditolak. Gaya visual mengikuti palet ZARQA di grandplan.

## Model data yang disimpulkan

| Entitas | Relasi dan bukti | Keyakinan |
| --- | --- | --- |
| Product, Variant, Media, Inventory | produk–varian–stok dari P1/P4 dan kode ZARQA | tinggi |
| Cart, CheckoutIntent, PriceQuote | F01/F02 dan kode ZARQA | tinggi |
| Order, Payment, Shipment, Return, Refund | P1/P2 dan kode ZARQA | tinggi untuk order/shipment/return; sedang untuk refund otomatis |
| Voucher, Campaign, Bundle | P5 dan kode voucher ZARQA | sedang |
| Customer, Conversation, Message, Consent | P1/P3; detail izin dan retensi perlu rancangan ZARQA | sedang |
| Event, DailyMetric, Attribution | P1/P2; definisi konversi perlu disepakati | sedang |
| StaffRole, Warehouse, AuditEvent | kode ZARQA dan kebutuhan operasional | tinggi |

## Batas replika

ZARQA membangun kemampuan bisnis yang setara untuk **satu toko**. Jaringan pembeli/penjual Shopee, rekening atau dompet Shopee, kredit iklan Shopee, program promosi eksklusif, konten/ulasan pengguna Shopee, algoritme privat, aset merek, dan API privat tidak dapat dipindahkan. Padanan ZARQA seperti promosi internal, analitik, chat dan pembayaran lewat penyedia sah dirancang terpisah.

## Ukuran dan langkah berikutnya

26 kelompok layar, 10 alur, sekitar 20 entitas: **XL**, dikerjakan per irisan vertikal. Tahap berikutnya adalah kontrak arsitektur dan backlog di [architecture.md](architecture.md), lalu pengujian parity dari [features.csv](features.csv). Saat ini observasi langsung Seller Centre dan pengukuran klik belum dilakukan.

## Retur, refund, dan gagal kirim di Shopee

Dibaca 22 Desember 2026 dari halaman publik. Pusat bantuan dan Seller Education Indonesia sebagian besar tidak terbaca, jadi angka tanpa sumber Indonesia ditandai.

| Aturan Shopee | Sumber | Di ZARQA |
| --- | --- | --- |
| Pembeli memilih alasan, bukti, lalu solusi: barang dan dana, atau dana saja (tidak diterima, tidak lengkap) | [Inspirasi Shopee ID, 2022](https://shopee.co.id/inspirasi-shopee/pesanan-tidak-sesuai-ini-cara-pengembalian-barang-di-shopee/) | Enam alasan. "Kurang" dan "tidak diterima" tanpa kirim balik. Foto wajib untuk rusak, tidak sesuai, dan kurang |
| Pengajuan hanya selama Garansi Shopee; setelahnya dana diteruskan ke penjual | [Inspirasi Shopee ID, 2024](https://shopee.co.id/inspirasi-shopee/jaminan-pengembalian-barang-atau-dana-di-shopee/) | 7 hari setelah paket tiba (bisa diubah), lalu pesanan selesai otomatis |
| Penjual menjawab dalam 2 hari; kalau diam, disetujui otomatis | [Bantuan Shopee PH](https://help.shopee.ph/portal/4/article/81230-[Return-Refund]-What-happens-after-a-seller-receives-my-return%2Frefund-request%3F-(ENG)); Indonesia tidak menyebut angka | 2 hari (bisa diubah). "Kurang" dan "tidak diterima" tetap menunggu keputusan orang |
| Refund ke ShopeePay 1x24 jam atau rekening 1-7 hari kerja; kartu 7-14 hari kerja | [Bantuan Shopee ID](https://help.shopee.co.id/s/article/Berapa-lama-proses-pengembalian-dana) | Kembali ke metode asal lewat Midtrans. VA dan minimarket lewat rekening yang diisi pembeli |
| Batas kirim balik, batas periksa barang, perlakuan ongkir dan stok | Tidak ditemukan | Pilihan ZARQA: batas periksa sama dengan batas respons; ongkir ikut kembali kalau salah toko dan semua barang diretur; stok kembali otomatis hanya kalau kurir belum pernah mengambil paket |

Tidak ditiru: tawar-menawar refund sebagian, sengketa yang diputus Shopee, dan refund ke saldo dompet.


## COD di Shopee

Dibaca 22 Desember 2026 dari hasil pencarian. Angka resmi 2026 tidak ditemukan dan sumbernya berbeda-beda, jadi di ZARQA semuanya bisa diatur owner.

| Aturan Shopee | Sumber | Di ZARQA |
| --- | --- | --- |
| Maksimal Rp5.000.000 per pesanan | [Inspirasi Shopee ID](https://shopee.co.id/inspirasi-shopee/syarat-pakai-shopee-cod-cek-dulu-belanja-semakin-praktis-dan-aman/) | Bawaan Rp5.000.000, batas atas Biteship Rp15.000.000 |
| Biaya penanganan dibayar pembeli, 0% lalu 3% | [detikFinance, 2021](https://finance.detik.com/berita-ekonomi-bisnis/d-5584410/mau-cod-an-belanja-online-simak-dulu-syarat-dan-ketentuannya-di-sini) | Bawaan 0%, bisa sampai 10% |
| Dua kali tidak menerima paket dalam 60 hari, COD diblokir | sumber yang sama | Bawaan sama, dihitung dari paket yang dikembalikan kurir |
| Hanya ekspedisi tertentu | sumber yang sama | Hanya layanan yang ditandai bisa COD oleh Biteship |

Tidak ditiru: COD Cek Dulu. Pre-Order tidak bisa COD; ini pilihan ZARQA.

## Saldo Penjual dan penarikan dana di Shopee

Dibaca 22 Desember 2026 dari Pusat Edukasi Penjual: [penarikan ke rekening](https://seller.shopee.co.id/edu/article/6992) (23 September 2026), [FAQ dana](https://seller.shopee.co.id/edu/article/15642), [Saldo Penjual](https://seller.shopee.co.id/edu/article/6995), [Penghasilan Saya](https://seller.shopee.co.id/edu/article/6993).

| Bagian | Shopee | Di ZARQA sekarang |
| --- | --- | --- |
| Penghasilan Saya | Tab Pending dan Sudah Dilepas, dengan estimasi tanggal dilepas | Tab Masih berjalan dan Sudah selesai, tanpa estimasi |
| Dana dilepas | 2 hari setelah paket tiba; tombol Pesanan Selesai dihapus sejak 17 September 2026 | Pesanan selesai otomatis 7 hari setelah tiba (bisa diubah) |
| Saldo | Satu angka yang bisa ditarik, tombol Tarik Dana, rekening bank | Belum ada |
| Transaksi | Saldo Masuk dan Keluar, tipe, tanggal, nomor pesanan, ekspor | Riwayat pembayaran, biaya, dan pencairan di halaman terpisah |
| Penyesuaian | Retur setelah dana dilepas memotong saldo | Refund retur tercatat di Refund dan biaya |
| Penarikan | Maksimal sekali sehari, minimal Rp10.000, gratis ke SeaBank, BCA, BNI, BRI, Mandiri; bank lain Rp3.000 | Catatan manual pencairan |
| Otomatis | Terjadwal sampai setiap hari, hanya ke SeaBank, bisa menyisakan saldo minimum | Belum ada |
| Keamanan | Password untuk membuka, PIN 6 digit untuk menarik, nama rekening sama dengan identitas, OTP untuk ganti rekening | Peran owner dan finance |

### Tempat uang ZARQA berada

- Pembayaran online ada di Midtrans. [Dashboard Midtrans](https://docs.midtrans.com/docs/balance-page-manage-withdraw-your-funds) punya penarikan manual dan jadwal otomatis harian, mingguan, atau bulanan, ke satu rekening. Dokumentasinya tidak menyebut API untuk membaca saldo ini atau menariknya.
- [Midtrans Payouts (Iris)](https://docs.midtrans.com/reference/payout-api-overview) punya API kirim uang, tetapi memakai saldo sendiri yang diisi lebih dulu atau rekening bank yang terhubung, dan perlu pendaftaran. Dokumentasinya tidak menyebut bahwa saldo pembayaran bisa jadi sumbernya.
- Uang COD ada di Biteship dan [ditarik dari dashboard](https://help.biteship.com/hc/en-us/articles/48425346404633-How-to-Withdraw-COD-Balance-on-the-Biteship-Dashboard). API untuk saldo atau penarikannya tidak ditemukan.

### Biaya COD Biteship

Dari ringkasan hasil pencarian; halaman bantuannya menolak pembacaan otomatis, jadi angka ini perlu dicocokkan di dashboard.

- Biaya dihitung dari nilai COD. Contoh SiCepat: 4%, 5%, atau 6% untuk pencairan 7, 5, atau 3 hari, minimal Rp2.000.
- Penarikan minimal Rp50.000, tanpa biaya, maksimal 1x24 jam kerja, satu permintaan pada satu waktu.
- Paket kembali: [biaya COD tidak ditagih](https://help.biteship.com/hc/en-us/articles/47699929054105-Will-COD-Fees-Still-Be-Charged-If-the-Package-Is-Returned), ongkir kirim tetap ditagih, ongkir balik tergantung kurir.
- Batas nilai: Rp10.000.000 di pusat bantuan, Rp15.000.000 di dokumentasi API.

### Cara lain supaya uang bisa ditarik dari web

Riset 22 Desember 2026. Pemilik menilai uang di dua tempat merepotkan, jadi patokannya satu saldo atau satu rekening.

| Jalur | Tarik dari web | Kendala |
| --- | --- | --- |
| Midtrans terjadwal ke satu rekening | Tidak perlu tombol, otomatis harian | Tidak ada API saldo di dokumentasi |
| Xendit | Bisa: [saldo tersedia](https://docs.xendit.co/docs/balance-overview) dipakai untuk penarikan dan payout, ada API dan mode tes | [Perorangan dan Perseroan Perorangan tidak diterima](https://docs.xendit.co/docs/indonesia-business-documents); kode pembayaran harus diganti dan diuji ulang; refund VA tidak disebut |
| DOKU Sub Account | API payout ada di [dokumentasi V1](https://developers.doku.com/wallet-as-a-service/sub-account/sub-account-v1) | [Hanya akun bisnis, lewat tim penjualan](https://docs.doku.com/wallet-as-a-service/sub-account); dokumentasi V2 tidak mencantumkan payout |
| iPaymu | Cek saldo lewat [API v2](https://docs.ipaymu.com/en/docs); penarikan dari dashboard dengan PIN | API pencairan ditujukan untuk platform banyak merchant |
| Duitku | Ada API disbursement | Halaman resminya tidak terbaca; menurut hasil pencarian hanya untuk badan hukum |

COD selalu lewat perusahaan pengiriman, jadi gerbang pembayaran mana pun tidak menyatukannya. API publik untuk menarik saldo COD tidak ditemukan di Biteship, KiriminAja, Komerce, atau Mengantar. Titik temunya adalah rekening bank yang sama, atau COD tetap mati.

### Yang dipakai brand lokal di web shop sendiri

Dilihat 22 Desember 2026 dari halaman publik situsnya. Platform dikenali dari kode halaman depan, jadi yang di balik layar tidak terlihat. Sekitar 17 situs lain tidak bisa dibuka, jadi ini contoh, bukan survei.

| Platform | Brand | Uang tokonya |
| --- | --- | --- |
| Shopify | Erigo, Compass, This Is April, Cotton Ink, Screamous, Lozy, Benang Jarum, Pijakbumi, Torch, Buttonscarves, Jiniso | Lewat gerbang pembayaran sendiri. Midtrans disebut di [Buttonscarves](https://www.buttonscarves.com/pages/payment-information) dan [Benang Jarum](https://benangjarum.com/pages/payment-information) |
| Plugo | Brodo, Heylocal, Zoya | Satu saldo EPAY dengan [Tarik Dana](https://help.plugo.co/pusat-bantuan/mengecek-dan-menarik-dana-dari-saldo-epay/) |
| WordPress | Velvet (WooCommerce, ada Midtrans dan DOKU di kodenya), Ventela | Tidak terlihat |
| Buatan sendiri (Next.js) | Eiger, 3Second, Hijup, Exsport | Tidak terlihat |

- COD jarang: [Torch](https://torch.id/pages/faq) menulis belum menyediakannya, dan daftar metode [Eiger](https://www.eigeradventure.com/faq/pembayaran) tidak memuatnya.
- Plugo menyatukan [COD](https://help.plugo.co/pusat-bantuan/fitur-cod-di-plugo/) dan pembayaran online dalam satu saldo karena platformnya yang menerima uang. COD-nya lewat ID Express, masuk saldo H+3, biaya penjual 2,4% sampai 6%, biaya pembeli 3% minimal Rp2.500, bisa dimatikan per produk, dan dibatasi jumlah pesanan per pembeli per hari.
- [Scalev](https://tutorial.scalev.com/a-z-withdrawal-scalev/) punya Pending dan Active Balance serta penarikan dengan OTP, tetapi saldonya tetap terpisah per gerbang pembayaran.

### Jasa Kirim dan Saldo Toko (dibangun)

Acuan: dua screenshot halaman Shipping Channel dari pemilik toko, 22 Desember 2026.

| Di Shopee | Di ZARQA |
| --- | --- |
| Sakelar per layanan, dikelompokkan | Sama. Kelompok Instan, Same Day, Next Day, Reguler, Hemat dan Kargo dari [daftar layanan Biteship](https://biteship.com/en/docs/api/couriers/overview) |
| Jeda pesanan instan | Sama, menyembunyikan Instan dan Same Day dari checkout |
| Auto Call Driver dengan menit | Sama, bawaan mati, dicek setiap 5 menit, satu kali percobaan per pesanan |
| COD per kelompok | Sakelar utama COD ditambah sakelar Next Day, Reguler, dan Kargo. Instan tidak punya COD |
| Persentase rute COD, lencana gratis ongkir | Tidak ada. Biteship tidak memberi angkanya dan ZARQA tidak punya program itu |
| SPX | Tidak ada, layanan khusus Shopee |

- Kurir instan dihitung dan dipesan memakai [koordinat](https://biteship.com/en/docs/api/rates/retrieve), jadi gudang dan alamat pembeli punya titik lokasi. Tanpa titik, layanan itu tidak ditawarkan.
- Jumlah kurir dibatasi paket Biteship: Starter 3, Grow 10, Scale 20.
- Pengaturan lama yang hanya menyimpan nama kurir tetap berjalan sampai sakelar pertama diubah.
- Saldo Toko menghitung dari titik awal yang diisi pemilik: ditambah pesanan dibayar, dikurangi pembatalan, refund lewat Midtrans, biaya, dan pencairan yang dicatat. Angkanya perkiraan dan bisa dicocokkan lagi kapan saja, paling lama 92 hari sekali.
- Belum diuji dengan Biteship asli: kode layanan, pesanan instan, dan panggilan driver otomatis.

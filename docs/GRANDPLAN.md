# ZARQA Fashion • Grandplan 1 · Foundation

**Grandplan 1 · Foundation** membangun fondasi satu toko ZARQA: transaksi yang aman, pengalaman belanja lengkap, operasional gudang dan staf, sampai siap diuji di staging. Grandplan ini selesai ketika gate tahap 0, 1, 3, 4, dan 5 di [status rilis](RELEASE_STATUS.md) lulus. Pada 23 Desember 2026 pemilik mengeluarkan tahap 2 (Fondasi Rust) dari Grandplan 1: toko berjalan di Next.js, prototipe Rust tetap ada di repo tetapi tidak menjadi syarat lulus. Grandplan berikutnya ditulis sebagai dokumen baru, dan dokumen ini tetap menjadi catatan fondasinya.

## Arah arsitektur saat ini

ZARQA memakai Next.js untuk web pelanggan dan Seller Center. Python di Firebase Functions menjalankan logika bisnis, integrasi kurir, pembayaran, serta transaksi yang sudah teruji. Rust menjadi pilihan untuk bagian inti yang terbukti perlu dipercepat berdasarkan pengukuran. Firebase tetap menyimpan data dan identitas. Shopee tetap menjadi referensi pengalaman belanja. ZARQA mempertahankan identitas visual dan aturan bisnis sendiri.

Pembaruan tahap di bawah mencatat pekerjaan dan pengujian sebelumnya, termasuk prototipe Leptos dan Axum. Prototipe tetap tersedia untuk pembanding dan pengujian.

**Rekomendasi rilis** — Mulai dari satu toko, satu gudang dan pembayaran rupiah. Buktikan satu pesanan dari pemilihan ukuran hingga diterima pembeli, termasuk jalur gagal. Pertahankan Next.js selama pengujian. Belum ada persetujuan migrasi data, perubahan konfigurasi produksi, atau penghentian aplikasi lama.

## Prinsip engineering ZARQA

### Akses staf yang diatur owner

Satu akun staf dapat memegang beberapa role ZARQA: operasional, kepala gudang (`warehouse_manager`), staf gudang (`warehouse_staff`), admin chat (`customer_support`), admin katalog (`catalog_manager`), marketing, keuangan, dan admin retur (`returns_manager`). Owner memiliki seluruh izin dan tidak perlu digabung dengan role lain. Marketing dapat membaca HPP untuk menilai margin voucher, tanpa hak mengubah HPP. Owner membuat akun staf dengan nama, email, dan role; sistem mengembalikan tautan setel kata sandi sekali pakai untuk diserahkan secara pribadi. Email yang sudah menjadi akun Firebase aplikasi lain tidak diambil alih; jika sudah menjadi akun ZARQA, owner dapat menemukannya melalui pencarian email lalu memberi role.

Izin ditentukan dari custom claims `zarqa_roles` yang hanya berlaku pada ZARQA. Klaim tunggal `zarqa_role` masih dibaca untuk akun lama sampai migrasi selesai. Klaim staging terpisah (`zarqa_staging_roles`/`zarqa_staging_role`). Perubahan akses ditulis hanya oleh callable owner, lalu dicerminkan di profil untuk tampilan; Firestore dan Storage Rules serta callable Python memeriksa klaim token, bukan isi formulir atau profil. Pencabutan hak pada sesi yang sudah aktif masih mengikuti masa berlaku ID token Firebase; sebelum rilis operasional, tambahkan mekanisme pemutusan sesi cepat dan audit perubahan role. Pembuatan akun serta perubahan role belum diaktifkan di Functions staging yang terisolasi.

**Urutan berikutnya:** validasi alur akun staf dari undangan sampai login dengan emulator, selesaikan pemutusan sesi dan audit akses, lalu kembali ke alur transaksi pembeli dan seller yang paling kritis dalam gate rilis. Jangan aktifkan transaksi staging atau produksi hanya karena skema role telah selesai.

- Utamakan kenyamanan pembeli. Jaga alur belanja tetap responsif di ponsel, tampilkan harga dan status yang jelas, serta pertahankan isian pengguna ketika data diperbarui.
- Rancang untuk pertumbuhan. Batasi jumlah dokumen yang dibaca, gunakan indeks dan pagination pada daftar, serta lindungi perubahan stok, pembayaran, dan pesanan dari pengulangan yang menghasilkan transaksi ganda.
- Ukur efisiensi sebelum mengubah arsitektur. Pantau jumlah pembacaan per halaman, latensi checkout, dan tingkat gagal. Uji alur pembeli dari awal sampai selesai dengan emulator. Gunakan API asli secukupnya untuk validasi yang membutuhkan respons penyedia.

## Ekspansi produk • pengalaman Shopee lengkap untuk satu toko ZARQA

**Referensi screenshot baru.** Pemilik memberikan 10 screenshot beranda pembeli EIGER dan 18 screenshot aplikasi Shopee Seller toko ZARQA. [Peta setiap cuplikan dan gap](../replica/screenshot-map.md) menjadi bukti tambahan grandplan. Pembeli menggabungkan kurasi konten EIGER dan kemudahan transaksi Shopee, dengan perbaikan khas ZARQA. Seller memakai padanan mandiri yang relevan bagi satu toko; layanan eksklusif Shopee ditandai tidak tersedia. Target tetap web responsif. Screenshot memuat aset merek dan data pelanggan, sehingga hanya dipakai sebagai referensi privat dan tidak dikirim bersama produk.

Irisan implementasi pertama menambahkan hero beranda yang dapat diatur owner pada `zarqa_storefront/home`, dibaca publik dari database ZARQA yang dipilih lingkungan. Rules membatasi tepat lima field, teks, tujuan tautan internal, cap waktu server, dan klaim owner ZARQA. Beranda menampilkan kategori serta koleksi dari maksimal 48 produk aktif terbaru; label “paling diminati” berarti yang paling banyak terjual **di antara 48 produk itu**, bukan seluruh katalog. Seller mendapat navigasi web ponsel, pusat pemasaran yang hanya menautkan alat aktif, dan performa tujuh tanggal UTC dari agregasi `daily_stats`. Data kunjungan, konversi, settlement, poin, newsletter, dan kampanye terjadwal tetap menjadi gap eksplisit sampai sumber data dan aturan operasionalnya siap.

Konsistensi responsif berlaku untuk ponsel (390 px), tablet (768 px), dan desktop (1440 px): konten, istilah, status, izin, dan aksi tetap sama. Navigasi bawah serta kartu pesanan dipakai sampai lebar tablet; navigasi atas dan tabel pada desktop. Setiap layar baru memerlukan pemeriksaan visual pada ketiga ukuran sebelum dinyatakan selesai.

Keputusan pemilik: ZARQA tetap **satu toko fashion**, dengan web pembeli dan Seller Center yang mencakup fungsi relevan dari Shopee. Cakupan meliputi penemuan produk, detail varian, keranjang, checkout, pembayaran, pesanan, pelacakan, retur, ulasan, chat dan notifikasi; serta dashboard seller, pesanan, pengiriman, katalog, stok, promosi, layanan pembeli, keuangan, analitik, dan pengaturan staf. Identitas visual tetap ZARQA: hijau zamrud, putih gading, dan emas lembut. Jangan memakai merek, aset, konten, data, jaringan, atau API privat Shopee.

[Pemetaan layar, alur dan bukti publik](../replica/recon.md), [matriks fitur dan gap implementasi](../replica/features.csv), serta [arsitektur dan urutan gelombang](../replica/architecture.md) menjadi bagian grandplan ini. Pemetaan dibuat memakai `replica-recon` dari repo `Jakeschincariol/replica-skill`; observasi langsung akun Seller Centre belum dilakukan. Status `partial` pada matriks hanya menunjukkan sebagian kode/alur sudah ada, bukan kesiapan produksi.

Urutan pelaksanaan: (A) tutup integritas transaksi, pemenuhan, pelacakan dan retur; (B) percepat pekerjaan seller harian; (C) katalog serta promosi; (D) chat, notifikasi, dan layanan pembeli; (E) keuangan dan analitik; (F) penyempurnaan pengalaman pembeli. Setiap gelombang harus punya bukti alur desktop/mobile, izin, keadaan gagal, pagination/biaya baca, tes emulator, dan CI sebelum deploy staging. Resource Firebase tetap khusus ZARQA dalam project bersama `zarqa-erp-system`, tanpa mengubah aplikasi lain. Rust hanya diaktifkan untuk modul kritis jika pengukuran membenarkan perubahan.

Antrean pesanan seller kini menyediakan filter status pembayaran atau pengiriman langsung dalam query Firestore, dengan maksimal 26 dokumen per halaman termasuk penanda halaman berikutnya. Filter memakai indeks `payment.status + createdAt` dan `shipping.status + createdAt` yang sudah ada; pergantian filter mengulang halaman pertama dan menghapus pilihan massal. Status pembayaran dan pengiriman kini dapat digabung dalam satu query (`payment.status + shipping.status + createdAt`), tersimpan di parameter URL `payment` dan `shipping`; tautan lama `queue` tetap dibuka sebagai filter yang sama. Staf dapat menyimpan sampai 8 kombinasi filter sebagai tampilan bernama di browser masing-masing (localStorage, tanpa data pesanan dan tanpa pembacaan Firestore tambahan); tampilan belum tersinkron antarperangkat. Indeks gabungan baru harus di-deploy ke staging sebelum filter gabungan dipakai di sana. SLA resmi masih terbuka.
Antrean menandai pesanan lunas yang masih `paid`/pengiriman `pending` setelah 24 jam sejak `paid_at`, selama belum ada proses pickup atau ID kiriman. Ini penanda pemeriksaan internal di halaman yang sudah terbaca, bukan janji SLA kepada pembeli dan tidak menambah query Firestore. Ambang 24 jam perlu disesuaikan setelah jam operasi gudang dan data nyata tersedia.

Dashboard seller menyediakan pintasan ke antrean pembayaran, pesanan lunas, kiriman menunggu kurir, retur, dan rekonsiliasi owner. Filter pesanan tersimpan di parameter URL `queue`, sehingga tautan dari dashboard, refresh, dan navigasi kembali membuka antrean yang sama. Kartu antrean menampilkan jumlah dari count aggregation Firestore saat dashboard dibuka: menunggu pembayaran, perlu dikemas (lunas dan pengiriman belum dimulai), menunggu kurir, dan retur aktif. Setiap kartu membuka daftar yang persis sama dengan hitungannya. Empat hitungan tidak mengunduh dokumen pesanan; Firestore menagih satu pembacaan per 1.000 entri indeks yang dihitung. Angka tidak diperbarui langsung; muat ulang halaman untuk angka terbaru.
Seller juga dapat membuka pesanan dengan ID lengkap langsung dari antrean; ini memakai satu pembacaan detail, bukan memindai halaman atau menjalankan pencarian tanpa batas. Detail membedakan sedang memuat, pesanan tidak ditemukan, dan gagal membaca.
Pilihan massal kini memisahkan kelayakan pickup dan cetak label. Pickup hanya ditawarkan untuk order lunas yang masih `paid` dengan pengiriman `pending` dan belum memiliki klaim atau ID kurir. Label hanya ditawarkan bila kiriman sudah tercatat dan memiliki resi. Toolbar menampilkan jumlah untuk setiap tindakan; server tetap memvalidasi ulang status terbaru sebelum berinteraksi dengan kurir. Tes lokal memeriksa batas kedua tindakan tanpa jaringan provider.
Hasil pickup massal disimpan di UI per pesanan: tercatat, perlu ditinjau, status belum pasti, dan belum dikirim. Klien mengirim maksimal tiga ID per callable secara berurutan. Bila respons satu chunk hilang, keberhasilan chunk sebelumnya tetap ditampilkan, chunk yang sedang berjalan ditandai belum pasti, dan chunk berikutnya tidak dikirim. Staf mendapat tautan detail untuk memeriksa status; tidak ada retry otomatis yang dapat membuat permintaan kurir ganda. Hasil ini belum menggantikan rekonsiliasi provider nyata.

## Pembaruan Phase 3 • pengalaman belanja

**Identitas ZARQA.** Shopee menjadi referensi alur belanja. Gunakan hijau zamrud gelap (#0B3129), putih gading (#F8F6F0), dan emas lembut (#CBB17B). Pakai serif untuk nama merek dan judul, sans serif untuk kontrol serta rincian harga. Pertahankan kontras teks pada tombol, navigasi dan status stok.

**Hasil lokal.** Beranda menyorot produk tersedia dengan harga terendah. Detail produk dirender di server dalam mode emulator. Galeri, opsi warna dan ukuran, stok, pengaturan jumlah, ulasan, favorit, serta tombol beli terhubung ke data Firebase lokal. Keranjang menampilkan variasi, harga per baris, subtotal pilihan dan tombol hapus. Checkout merinci ongkir dan potongan. Urutan dan filter stok disimpan dalam URL.

**Pengujian.** Chrome memverifikasi detail tanpa JavaScript, galeri depan dan belakang, perubahan ilustrasi warna, reset jumlah dan ukuran, pemulihan filter setelah muat ulang serta lebar 360, 390, 768 dan 1440 px. Uji dua kaos dari keranjang menghasilkan Rp130.000 + Rp15.000 ongkir. Uji Beli Sekarang satu kaos menghasilkan Rp80.000 termasuk ongkir. Semua pembayaran dan pengiriman disimulasikan.

**Ringkasan keuangan.** Halaman Owner `/seller/finance` menjumlahkan pesanan lunas per periode WIB (hari ini, 7 hari, bulan ini, bulan lalu, atau rentang sampai 92 hari) berdasarkan `payment.paid_at`: penjualan barang, diskon voucher, ongkir dibayar pembeli, total, serta pesanan lunas yang kemudian dibatalkan. Angka memakai agregasi Firestore sehingga tidak mengunduh pesanan; rincian per hari tersedia sampai 31 hari, dan daftar pesanan di bawahnya dipaginasi 25 per halaman untuk menelusuri setiap angka. Biaya Midtrans, ongkir ke kurir, HPP, refund retur, settlement, dan ekspor masih terbuka.

**Notifikasi pembeli.** Trigger `on_order_notify_buyer` membandingkan pesanan sebelum dan sesudah setiap perubahan, lalu menulis notifikasi ke `users/{uid}/notifications` untuk pembayaran diterima atau batal, paket dijemput, dalam perjalanan, dan tiba, kirim ulang atau pembatalan pengiriman, serta keputusan retur. ID notifikasi tetap per perubahan sehingga trigger yang diulang tidak membuat salinan. Pembeli melihat lonceng dengan jumlah belum dibaca (dibatasi 10 dokumen per baca) dan halaman `/notifications` berisi 30 notifikasi terbaru; Rules hanya mengizinkan pemilik membaca dan menandai dibaca. Jadwal harian `purge_old_buyer_notices` (03.30 WIB) menghapus notifikasi berumur lebih dari 90 hari, paling banyak 4.000 per putaran, dan hanya dokumen bertanda `source: zarqa_order` di `users/{uid}/notifications` karena project Firebase dipakai bersama aplikasi lain; notifikasi yang dibuat sebelum penanda ini ada tidak ikut terhapus. Pembeli dapat mematikan jenis notifikasi (pembayaran, pengiriman, retur, pesan) di halaman notifikasi; pilihan disimpan di `users/{uid}/preferences/notifications` dan dibaca Functions sebelum menulis notifikasi baru. Email dan WhatsApp masih terbuka; push dijelaskan di bawah.

**Notifikasi HP.** Pembeli (Pengaturan Akun) dan staf (Notifikasi) menyalakan push per perangkat. Perangkat tercatat di `zarqa_push_devices/{sha256 token}-{buyer|staff}`; Rules menolak ID yang bukan hash tokennya dan pendaftaran staf oleh akun biasa. Functions mengirim lewat Firebase Cloud Messaging setelah notifikasi dalam aplikasi tersimpan, sehingga jenis yang dimatikan pembeli juga tidak dikirim dan kegagalan push tidak menghilangkan notifikasi. Token yang mati dihapus. Keluar, menghapus akun, atau mencabut seluruh role staf juga menghapus perangkat. iPhone membutuhkan ZARQA di Layar Utama (`app/manifest.ts`). Emulator tidak mengirim push. Runtime Functions butuh `cloudmessaging.messages.create`.

**Bantuan AI untuk staf.** Callable `ai_assist` memakai Gemini di Vertex AI (`functions/adapters/vertex.py`) dengan identitas akun layanan Functions, tanpa kunci. Ada dua kegunaan: konsep balasan chat dan jawaban Asisten Penjual dari panduan tertulis. Staf selalu membaca dan mengirim sendiri. Model menerima 12 pesan terakhir, produk, status pesanan, COD, retur, dan pertanyaan umum; nama, telepon, dan alamat akun tidak dikirim, dan nomor panjang serta email di isi chat disamarkan. Owner menyalakannya di Pengaturan chat (`zarqa_settings/ai`, awalnya mati). Batasnya 300 permintaan sehari. Runtime Functions butuh `aiplatform.endpoints.predict`.

**Promo otomatis.** `functions/services/promo_planner.py` berjalan di dalam scheduler per jam `remind_idle_carts`, jadi tidak ada Function baru. Mulai pukul 15.00 WIB sehari sebelumnya ia membuat rancangan di `zarqa_promo_plans/{putaran}-{tanggal}`: flash sale harian, diskon mingguan mulai Senin, serta tanggal kembar dan gajian (25 sampai 27). AI hanya memilih produk, besar diskon, nama, dan alasan; harga dihitung kode dengan batas `zarqa_settings/ai_promo` (diskon paling besar dan untung di atas HPP). Produk tanpa HPP tidak ikut dan HPP tidak dikirim ke AI. Saat disetujui, stok, HPP, dan promo lain diperiksa ulang dalam satu transaksi. `auto` mati secara bawaan. Setelah selesai, unit terjual dicatat dan dipakai rancangan berikutnya. Jika AI gagal, produk dipilih dari stok terbanyak yang lambat terjual dan alasannya tertulis di rancangan.

**Pesan per pesanan.** Sebagai pengganti terbatas chat (chat real-time tetap ditunda), pembeli dan staf bertukar pesan asinkron di detail pesanan. Pesan disimpan di `orders/{id}/messages`, hanya bisa ditambah (tanpa ubah atau hapus), maksimal 1.000 karakter, dengan waktu server; Rules mengizinkan pembeli pemilik pesanan dan staf saja. Trigger `on_order_message_created` menulis ringkasan ke `order_chats/{id}` untuk kotak masuk staf `/seller/messages` (Perlu dibalas atau Semua, 25 per halaman) dan membuat notifikasi in-app saat staf membalas. Halaman menampilkan 50 pesan terakhir. Belum ada lampiran gambar, status dibaca, atau batas frekuensi pengiriman. Sejak 23 Desember 2026 setiap pembeli punya satu percakapan dengan toko; lihat "Chat satu percakapan".

**Template balasan yang belajar.** Staf mengelola hingga 30 template di `/seller/messages/templates` (koleksi `zarqa_reply_templates`, hanya staf). Di panel pesan, tiga saran teratas diurutkan dengan naive Bayes dari kebiasaan staf: setiap balasan yang dikirim memakai template mencatat kata penting dari pesan terakhir pembeli (tanpa sapaan dan kata pengisi, maksimal 8 kata per pesan dan 300 kata per template) serta status pesanannya. Template baru tetap ditemukan lewat kata di judul dan isinya. `{pesanan}`, `{status}`, `{resi}`, dan `{kurir}` terisi dari pesanan. Rules hanya mengizinkan penambahan satu pemakaian per pembaruan dan tidak membiarkan riwayat dipalsukan saat membuat atau mengubah template. Semua berjalan di Firestore tanpa layanan AI luar; draf balasan dengan model bahasa masih terbuka.

**Pencarian.** Halaman `/search` mencocokkan setiap kata kueri ke nama, kategori, warna dan ukuran varian, serta deskripsi; huruf besar, aksen, dan tanda baca diabaikan. Kata lima huruf atau lebih boleh salah ketik satu huruf (sembilan huruf ke atas dua huruf), dan awalan kata langsung cocok saat mengetik. Hasil diurutkan menurut kesesuaian, terbaru, terlaris, harga, atau rating; urutan dan halaman tersimpan di URL, 24 produk per halaman dengan tombol muat lebih banyak. Hasil kosong menyarankan kata lain dan tautan kategori. Pencarian masih membaca seluruh katalog aktif sekali per kunjungan (di-cache klien); setelah katalog melewati beberapa ratus produk, perlu indeks pencarian.

**Filter kategori.** Halaman kategori punya filter ukuran dan warna (dengan jumlah produk per pilihan), rentang harga, dan hanya yang tersedia. Ukuran, warna, dan stok harus cocok pada varian yang sama, jadi "M hitam tersedia" tidak tertukar dengan M merah yang habis. Urutan sama dengan pencarian (tanpa kesesuaian), 24 produk per halaman, dan semua filter tersimpan di URL. Halaman pencarian memakai panel filter yang sama; pilihannya diambil dari hasil kata kunci, dan kata kunci, filter, serta urutan tersimpan bersama di URL. Belum ada subkategori atau atribut selain ukuran dan warna.

**Kampanye beranda.** Owner menjadwalkan kampanye di `/seller/storefront` dengan judul, deskripsi, teks tombol, tujuan tombol (hanya halaman kategori atau pencarian toko ini), serta waktu mulai dan selesai dalam WIB, paling lama 90 hari. Selama jadwal berjalan, kampanye menggantikan teks hero beranda dan menampilkan batas waktunya; jika bertumpuk, kampanye yang mulai paling akhir yang tampil, dan setelah selesai beranda kembali ke hero biasa. Rules membatasi penulisan ke owner, menolak tautan keluar, jadwal terbalik, jadwal yang sudah lewat, dan kolom tambahan. Gambar kampanye, kumpulan produk, dan halaman kampanye khusus belum ada.

**Flash sale terjadwal.** Owner mengatur `products/{id}.flashSale` di halaman edit produk: harga flash di bawah harga jual, jam mulai dan selesai dalam WIB (paling lama 7 hari), dan kuota unit. Checkout memakai harga flash hanya bila waktu sedang berjalan dan pesanan masih muat dalam kuota (beberapa SKU dari produk yang sama berbagi kuota); kuota terpakai bersama reservasi stok, item pesanan menyimpan `flash_sale_id` dan `regular_price`, dan pesanan kedaluwarsa atau gagal bayar mengembalikan kuota sale yang sama. Toko menampilkan harga flash, harga normal dicoret, dan sisa kuota; total tetap dikonfirmasi server. Rules: hanya owner yang boleh mengubah, sale yang sama tidak bisa mereset kuota terpakai, dan harga jual tidak boleh turun ke harga flash.
**Log audit staf.** `zarqa_audit` mencatat siapa mengubah apa. Trigger dengan auth context pada produk, HPP (`costs`), voucher, `zarqa_storefront/home`, dan kampanye beranda mencatat tulisan yang dibuat staf (bukan tulisan Functions seperti reservasi stok) beserta daftar field yang berubah, dengan nilai dipendekkan, perubahan stok diringkas per SKU, dan field yang bergerak sendiri diabaikan; ID entri = ID event sehingga trigger ulang tidak menggandakan. Callable perubahan peran, keputusan dan langkah retur (selain kirim oleh pembeli), refund, tindak lanjut pengiriman, dan tinjauan pembayaran menambah entri setelah berhasil; kegagalan mencatat tidak menggagalkan aksinya. `/seller/audit` khusus owner, bisa disaring per jenis (indeks `targetType` + `createdAt`), dan entri dihapus setelah 365 hari oleh job pembersih harian.
**Impor dan ekspor produk CSV.** Di `/seller/products`, owner bisa mengekspor sampai 2.000 produk terbaru ke CSV (satu baris per varian, sel teks dikutip dan rumus spreadsheet dinetralkan) lalu mengimpor kembali. Baris dengan `product_id` sama digabung jadi satu produk; `product_id` kosong berarti produk baru (digabung per nama). Sebelum menyimpan ada pratinjau per produk: baru, diubah (dengan daftar perubahannya), tidak berubah, atau tidak bisa disimpan, plus galat per baris. Simpan berjalan per produk dalam transaksi memakai `reconcileVariants`, jadi stok tidak boleh di bawah unit yang dipesan dan penjualan yang terjadi setelah pratinjau tidak tertimpa. Varian yang tidak ada di file dan gambar selain gambar utama tetap; HPP tidak ikut. Batas 1.000 baris, 200 produk, 2 MB per impor.
**Riwayat stok dan stok menipis.** Trigger `on_product_stock_history` (dengan auth context) mencatat setiap perubahan stok atau unit dipesan per SKU di `products/{id}/stock_history`, dengan alasan dari selisihnya (dipesan, batal, terjual, retur masuk, varian baru/dihapus) dan UID staf bila perubahan datang dari staf. ID entri tetap per event sehingga trigger ulang tidak menggandakan; entri dihapus setelah 180 hari oleh job pembersih harian (indeks collection group `source` + `createdAt`). `zarqa_stock_alerts/{productId}` berisi varian aktif yang tersedia 3 unit atau kurang dan hilang saat stok pulih; dashboard menampilkan 8 produk terendah dan halaman edit produk menampilkan 30 perubahan terakhir. Hanya staf yang bisa membaca. Produk lama baru masuk peringatan setelah ditulis lagi.
**Profil pelanggan.** Trigger `on_order_customer_summary` menjaga `zarqa_customers/{uid}`: jumlah pesanan dibayar, total belanja, pengajuan retur, waktu bayar pertama dan terakhir, serta kontak terbaru dari pesanan. Setiap kejadian dihitung sekali lewat penanda `applied/{orderId}-{event}` dalam transaksi yang sama, dan pembayaran lama yang datang terlambat tidak menimpa kontak terbaru. `/seller/customers` menampilkan semua pelanggan atau segmen Baru (bayar pertama 30 hari terakhir), Langganan (3+ pesanan), dan Lama tidak belanja (90 hari tanpa pembayaran); setiap segmen cukup satu field berindeks. Halaman pelanggan menampilkan ringkasan dan 20 pesanan terbaru, dan detail pesanan seller menautkan ke sana. Hanya owner, customer support, dan operasional yang bisa membaca profil berisi kontak dan belanja. Pesanan sebelum fitur ini dihitung dengan `scripts/backfill_customer_summaries.py` (dry run dulu, lalu `--apply`), yang dijalankan owner.
**Batas pesan pembeli.** Pembeli bisa mengirim paling banyak 10 pesan per pesanan dalam jendela satu jam. Pesan dan penghitung `orders/{orderId}/chat_limits/buyer` ditulis dalam satu transaksi; Rules menolak pesan pembeli tanpa penghitung yang ikut berubah, menolak lompatan hitungan, dan hanya mengizinkan jendela baru setelah satu jam lewat. Kotak pesan menampilkan sisa kuota dan jam boleh kirim lagi (WIB). Pesan staf tidak dibatasi. Di percakapan toko batasnya 30 pesan per jam.
**Notifikasi staf.** Functions menulis notifikasi ke `zarqa_staff_notices` saat pesanan dibayar, pembeli mengajukan retur, pengiriman masuk status bermasalah (per percobaan kirim), dan saat pertanyaan pembeli mulai menunggu balasan (pertanyaan beruntun hanya satu notifikasi sampai staf membalas). ID tetap per perubahan sehingga trigger ulang tidak menggandakan. Halaman `/seller/notifications` menampilkan 25 per halaman dengan tanda Baru; ikon lonceng di Seller Center menampilkan jumlah yang dibuat setelah kunjungan terakhir staf itu (`users/{uid}/preferences/staff_inbox`), dihitung dengan agregasi. Hanya staf yang bisa membaca, klien tidak bisa menulis, dan notifikasi dihapus setelah 90 hari oleh job pembersih harian. Push dan email belum ada.
**Pengaturan gudang dan kurir.** Owner mengisi `/seller/settings/shipping`: nama kontak, telepon, alamat, dan area gudang (lewat pencarian wilayah yang sama dengan buku alamat), serta kurir yang aktif dari 10 kurir yang dikenal. Disimpan di `zarqa_settings/shipping`; `calculate_shipping`, checkout, dan pickup membacanya (cache 1 menit per instance) dan memakai konfigurasi `BITESHIP_ORIGIN_*` bila belum ada. Ongkir hanya meminta kurir aktif, jadi checkout menolak kurir yang dimatikan; area simulasi `LOCAL-` tetap ditolak saat memakai Biteship sungguhan. Staf bisa membaca, hanya owner yang bisa mengubah, dan dokumen tidak bisa dihapus. Banyak gudang belum ada.

**Pengaman margin voucher.** Saat owner membuat voucher, halaman voucher memuat produk aktif beserta HPP (`costs/current`, hanya owner) dan menghitung kasus terburuk per produk: keranjang terkecil produk itu saja yang memenuhi minimal belanja, dengan potongan dihitung sama seperti checkout (persen dibulatkan ke bawah, maksimal diskon, tidak melebihi subtotal). Produk yang bisa terjual di bawah HPP ditampilkan beserta besar ruginya; owner harus mengubah syarat atau mencentang konfirmasi untuk syarat yang persis itu. Voucher yang sudah ada diberi tanda "Bisa rugi". Produk tanpa HPP disebutkan dan tidak diperiksa. Gabungan dengan paket hemat belum dihitung karena paket masih di PR terpisah.

**Paket hemat.** Owner membuat paket 2 sampai 4 produk di `/seller/bundles` dengan potongan rupiah per paket (`zarqa_bundles`, paling banyak 50 aktif). Setiap paket lengkap di keranjang mendapat potongan itu; satu unit hanya dihitung untuk satu paket, dan paket dengan potongan terbesar dipakai lebih dulu (seri diurutkan menurut id). Checkout callable menghitungnya di server sebelum voucher: syarat belanja minimum dan persentase voucher memakai subtotal **setelah** potongan paket. Total serta kuota flash sale dikonfirmasi lagi di transaksi server; tampilan checkout menghitung harga flash per jumlah yang masih tersedia agar estimasi selaras. Pesanan menyimpan `financials.bundle_discount` dan `bundles`, sedangkan Midtrans menerima baris "Paket hemat". Halaman produk menampilkan paket yang memuat produk itu bila semua produknya aktif. Paket bisa dinonaktifkan atau dihapus; pesanan lama tetap menyimpan potongannya. Peringatan margin voucher belum mencakup kombinasi paket dan flash sale sehingga kombinasi promosi perlu pemeriksaan manual sebelum produksi.

**Siaran ke pembeli (opt-in).** Pembeli menyalakan "Promosi dan kabar koleksi" di pengaturan notifikasi (`users/{uid}/preferences/promotions`, `updatedAt` mencatat perubahan persetujuan; bisa dimatikan kapan saja). Owner menulis siaran di `/seller/broadcasts` (judul, pesan 300 karakter, tautan halaman ZARQA saja) yang masuk ke `zarqa_broadcasts` sebagai antre. Trigger `on_broadcast_created` mengklaimnya dalam transaksi, menolak bila siaran terakhir kurang dari 24 jam lalu (`zarqa_settings/broadcast_state`), lalu menulis satu notifikasi `promo` per pembeli yang setuju dengan id tetap per siaran, jadi percobaan ulang tidak menggandakan. Notifikasi ikut dibersihkan setelah 90 hari. Index collection group `preferences.zarqaPromotions` perlu dideploy. Email dan WhatsApp belum ada.

**Kabar stok tersedia dan turun harga.** Di lembar pilihan varian, pembeli bisa meminta dikabari untuk ukuran yang habis (`users/{uid}/stock_alerts/{productId}__{sku}`, Rules memastikan id cocok dan produk ada). Trigger `on_product_buyer_alerts` membandingkan produk sebelum dan sesudah: varian yang stok tersedianya (stok dikurangi reservasi) naik dari 0 mengirim satu notifikasi ke setiap pembeli yang menunggu lalu menghapus permintaannya; harga yang turun mengirim satu notifikasi per harga baru ke pembeli yang memfavoritkan produk itu. Jenis notifikasi baru `product` ("Stok dan harga") bisa dimatikan di pengaturan. Id notifikasi tetap, jadi percobaan ulang tidak menggandakan. Field override collection group `stock_alerts.productId` dan `wishlist.productId` perlu dideploy.

**Stok paket kembali.** Setelah staf memilih batalkan untuk refund pada kiriman yang kembali atau ditolak, pengelola retur atau gudang mencatat kondisi paket dan jumlah barang yang layak jual lewat callable `record_returned_parcel_stock`. Stok varian asli bertambah dalam satu transaksi, keputusan tercatat sekali di `orders/{id}/internal/parcel_return`, `shipping.parcel_stock` menampilkan hasilnya, dan log audit mencatat aksinya. Paket yang dimusnahkan kurir tidak punya keputusan stok. Pengembalian dana tetap manual.

**Poin loyalitas.** Owner mengatur di `zarqa_settings/loyalty` (bawaan nonaktif; 1 poin per Rp1.000 belanja barang, 1 poin = Rp1, maksimal 50% harga barang, hangus setelah 12 bulan tanpa aktivitas). Checkout memvalidasi dan memotong poin di dalam transaksi, pesanan batal/kedaluwarsa mengembalikannya, trigger `on_order_loyalty` memberi poin sekali saat pesanan selesai, dan pembersihan harian menghapus saldo yang tidak aktif. Saldo dan riwayat di `zarqa_loyalty/{uid}` hanya ditulis Functions; pembeli melihatnya di Poin Saya.
**Artikel dan Jurnal ZARQA.** Owner menulis artikel di `/seller/articles`: judul, alamat (slug sebagai id dokumen `zarqa_articles/{slug}`), ringkasan, isi teks biasa (baris kosong = paragraf, `## ` = subjudul, `- ` = daftar; tidak ada HTML yang dirender), sampul dari host gambar yang diizinkan `next.config`, sampai 6 produk terkait, status draf atau terbit, dan waktu terbit WIB. Pembeli membaca di `/artikel` dan `/artikel/{slug}` (tautan di footer beranda); Rules hanya membuka artikel terbit yang waktunya sudah lewat. Index `(status, publishAt desc)` perlu dideploy.
**Atribusi promosi.** Storefront menyimpan sentuhan terakhir yang bukan langsung (host perujuk dari luar atau parameter `utm_source`, `utm_medium`, `utm_campaign`) di `localStorage` selama 30 hari dan mengirimnya bersama checkout, di luar kunci percobaan ulang supaya tidak membuat pesanan kedua. `checkout_payment` membersihkannya dan menyimpannya sekali di `orders/{id}.attribution` tanpa pernah menggagalkan pembayaran. Saat pesanan lunas, agregasi `daily_stats` juga menambah `zarqa_attribution_daily/{tanggal}`: pesanan dan pendapatan per kanal, kampanye, dan voucher (pesanan tanpa sumber dihitung "langsung"). Owner melihatnya di `/seller/attribution` untuk 7 atau 30 hari. Model hanya sentuhan terakhir.
**Analitik kunjungan dan konversi.** Storefront mengirim kejadian anonim (kunjungan, lihat produk, tambah ke keranjang, buka checkout) ke callable `track_visit` dengan id sesi acak di `sessionStorage`; tidak ada uid, IP, atau user agent yang disimpan. Server menghitung setiap langkah dan setiap produk sekali per sesi per tanggal UTC lewat `zarqa_visit_sessions` (kedaluwarsa lewat kebijakan TTL `expiresAt`, 2 hari) dan menambah `zarqa_traffic_daily/{tanggal}` serta `products/{id}`. Sumber dibaca dari host perujuk dan `utm_source`: langsung, mesin pencari, media sosial, marketplace, kampanye, situs lain. Halaman performa menampilkan corong tujuh hari, konversi sesi ke pesanan lunas (dari `daily_stats`), sumber, dan produk paling banyak dilihat dengan rasio ke keranjang. Hanya staf yang bisa membaca; tidak ada yang bisa menulis selain Functions. Kebijakan TTL perlu dideploy bersama index. Kejadian yang sama membawa LCP, INP, dan CLS dari peramban pengunjung (paling banyak satu sampel per ukuran per sesi per hari, tanpa identitas). Server hanya menyimpan jumlah per rentang, lalu Performa toko menampilkan batas atas rentang p75 per HP dan desktop.

**Batas beli per pesanan.** Produk bisa punya `maxPerOrder` (1 sampai 99) dari form produk; Rules menolak nilai lain. Checkout di server menjumlahkan unit produk itu di semua varian dan menolak pesanan yang melebihi batas sebelum stok direservasi. Lembar pilihan varian membatasi jumlah dan menampilkan batasnya. Nilai yang tidak valid dianggap tanpa batas, dan batas belum dihitung lintas pesanan.

**Batas beli per pembeli.** Selain batas per pesanan, produk bisa diberi `maxPerBuyer` (1–99): jumlah maksimal yang boleh dimiliki satu akun dari semua pesanannya yang tidak dibatalkan. Checkout menghitungnya di dalam transaksi lewat query pesanan pembeli per produk (maksimal 200 pesanan), sehingga pesanan yang dibatalkan atau kedaluwarsa langsung membebaskan kuotanya tanpa penghitung terpisah. Query ini memerlukan indeks `orders (userId, productIds array-contains)`; indeks itu harus terbit di staging sebelum fitur dipakai.
**Pengingat keranjang.** Jadwal `remind_idle_carts` berjalan tiap jam dan mencari `carts/{uid}` berisi barang yang terakhir berubah 24 sampai 72 jam lalu (maksimal 300 per putaran). Pemilik yang punya profil ZARQA mendapat satu notifikasi `cart` per versi keranjang (id `cart-{updatedAt}`), dengan tautan ke keranjang. Jenis ini bisa dimatikan di pengaturan notifikasi. Tidak ada email atau WhatsApp.

**Stock opname.** Manajer gudang mencatat hitungan rak per varian dari halaman edit produk. Callable `record_product_stock_count` menetapkan stok dalam satu transaksi, menolak hitungan di bawah unit yang sudah dipesan, menyimpan hitungan di `products/{id}/stock_counts`, dan menandai produk dengan `lastStockCount`. Riwayat stok mencatat perubahannya sebagai "Stock opname" atas nama penghitung, dan log audit mencatat selisihnya. Mengirim ulang `countId` yang sama tidak menghitung dua kali. Halaman `/seller/stock-counts` menampilkan hitungan dari semua produk (query collection group dengan index `stock_counts.createdAt`) dan bisa diunduh sebagai CSV.

**Pencabutan akses staf seketika.** Saat owner mencabut salah satu peran staf, Functions me-revoke refresh token (cookie sesi ikut tidak berlaku karena middleware memeriksa revoke) dan menulis `zarqa_access_revocations/{uid}` berisi batas waktu token. Rules dan `require_role` menolak token staf yang terbit sebelum batas itu, sehingga akses lama tidak bertahan sampai satu jam. Pemeriksaan hanya berjalan setelah sebuah peran cocok, sehingga pelanggan tidak menambah pembacaan; staf membayar satu pembacaan per permintaan. Penanda terhapus otomatis lewat TTL setelah 65 menit. Aplikasi staf yang terbuka memperbarui token begitu profilnya berubah, dan keluar bila sesinya sudah dicabut. Sebelum dipakai di staging, Rules, TTL `zarqa_access_revocations.expiresAt`, dan Functions perlu diterbitkan.

**Laporan stok menipis.** Pengelola gudang mengatur batas stok menipis (0–50 unit, bawaan 3) di `/seller/stock`; Functions menerapkannya ke semua produk saat batas berubah dan setiap hari. Laporan mengurutkan varian dari penjualan 30 hari terakhir dan memperkirakan kapan habis. Penjualan dihitung dari riwayat stok hanya saat varian mulai menipis lalu disegarkan harian, sehingga penjualan biasa tidak menambah pembacaan. Varian yang terjual minimal 3 unit dalam 30 hari mengirim notifikasi staf "Varian laris hampir habis" saat mulai menipis.

**Ekspor pesanan untuk pembukuan.** Ringkasan keuangan dan CSV kini memuat potongan paket hemat, sehingga penjualan dikurangi voucher dan paket hemat lalu ditambah ongkir sama dengan total dibayar. CSV juga memuat kode voucher, kurir, dan jumlah barang per pesanan. Potongan paket hemat dan poin memakai permintaan agregasi kedua karena satu permintaan Firestore dibatasi lima agregasi. Halaman detail pesanan pembeli dan seller memakai rincian yang sama (ongkir, paket hemat, voucher, poin, lalu total), sehingga jumlahnya selalu cocok dengan total dibayar.

**Semua tes emulator di CI.** Langkah emulator CI sebelumnya hanya menjalankan `test_transactions.py -k voucher` dan `test_payment_review.py`, sehingga tes emulator audit, notifikasi, ringkasan pelanggan, chat, riwayat stok, tindak lanjut pengiriman, dan sebagian besar transaksi checkout tidak pernah berjalan. Sekarang seluruh `functions/tests` dijalankan di bawah emulator dengan `FIRESTORE_EMULATOR_HOST` eksplisit dan daftar tes yang dilewati (`-rs`). Tes purge notifikasi membersihkan dokumennya sendiri agar tidak menghabiskan batch purge pada run berikutnya.

**Aturan tumpuk promo.** Unit yang dibeli dengan harga flash sale tidak dihitung untuk paket hemat, dan checkout memberi tahu pembeli bila hal itu terjadi. Voucher tetap berlaku di atas sisa total barang. Checkout menolak voucher yang membuat total barang jatuh di bawah HPP; produk tanpa HPP tidak diperiksa. Harga flash dan potongan paket ditetapkan staf yang melihat HPP, jadi keduanya tidak ditolak.

**Promosi per varian.** Flash sale (`/seller/flash-sale`) punya harga, kuota, dan sakelar sendiri untuk setiap varian. Diskon toko (`/seller/discounts`, `products/{id}.promo`) memberi harga per varian selama jadwal paling lama 180 hari. Urutan harga: flash sale, diskon toko, lalu harga biasa. Voucher berlaku untuk seluruh toko, produk tertentu, atau varian tertentu (`scope`); minimum belanja dan potongan hanya dihitung dari barang yang masuk. Paket hemat memilih varian yang ikut, dan kombo hemat memberi harga khusus untuk produk tambahan saat produk utama dibeli. Semua harga dihitung ulang di checkout.

**Chat satu percakapan.** Chat pembeli tersimpan di `zarqa_shop_chats/{buyerId}` dengan satu ringkasan `order_chats/shop-{buyerId}`; pesan lama di pesanan tetap di tempatnya dan ditampilkan bersama. Pesan bisa membawa kartu produk, pesanan, atau voucher. Seller mengatur jam kerja, balasan otomatis, balasan di luar jam kerja, dan pertanyaan umum di `/seller/messages/settings`, tanpa AI. `zarqa_chat_daily` mencatat pertanyaan yang dibalas staf dalam 12 jam; balasan otomatis tidak dihitung. Pencarian membaca 300 percakapan terbaru.

**Pekerjaan terbuka.** Ilustrasi lokal untuk sepuluh produk contoh perlu diganti dengan foto resmi saat tersedia. Panduan menampilkan cara mengukur jika kolom sizeGuide belum diisi. Panduan ukuran kini bisa diisi staf di Seller Center. Pelacakan serta validasi produksi masih terbuka.

**Pemilih wilayah alamat.** Formulir alamat Next.js tidak lagi meminta pembeli mengetik ID wilayah. Pembeli mencari kecamatan, kota, atau kode pos, lalu memilih dari daftar. Callable `search_areas` memanggil [pencarian area Biteship](https://biteship.com/en/docs/api/maps/search_area) (`GET /v1/maps/areas`, `type=single`) hanya untuk pengguna yang masuk, setelah jeda ketik, minimal 3 huruf atau 5 angka kode pos, dan menyimpan hasil per teks selama 6 jam dalam satu instance karena panggilan dengan kunci produksi memotong kuota Maps. Tanpa kunci Biteship, pencarian memakai tiga area fiktif `LOCAL-…` yang hanya berlaku untuk ongkir simulasi. Kebijakan biaya testing mode Biteship untuk Maps belum terkonfirmasi karena halaman bantuannya tidak dapat dibaca; periksa sebelum mengisi kunci testing. Prototipe Rust belum memakai pemilih ini.

## Pembaruan Phase 2 • fondasi lokal Rust

[Implementasi Rust](../rust/README.md) menyajikan HTML katalog lewat Axum dan Leptos SSR dalam mode emulator. Halaman beranda, kategori, dan pencarian memuat snapshot publik yang sama untuk hydration. Filter stok dan urutan harga aktif setelah WebAssembly siap. Kartu menampilkan harga, potongan jika ada harga pembanding, rating bila tersedia, jumlah terjual dan status stok.

| Pengujian | Bukti lokal |
|---|---|
| Tanpa JavaScript | 10 kartu produk terbaca, tautan kategori dan hasil pencarian kosong berfungsi |
| Hydration | Pengurutan harga naik dan turun berhasil tanpa memuat ulang halaman. Tidak ditemukan overflow horizontal pada lebar 360, 390, 768 dan 1440 px |
| Paginasi | 50 produk aktif dalam dua halaman, tanpa duplikasi. Produk nonaktif dikecualikan dan pencarian menjangkau hasil setelah kelompok pertama |
| Sesi | Axum mengarahkan anonim ke login, menolak pelanggan di Seller Center, membatasi pengelolaan pengguna ke owner, dan menolak sesi setelah logout |
| Regresi | Empat pengujian Rust lulus, termasuk pemisahan HPP dari HTML publik. Tes Chrome mengulang pembelian Rust dan Next.js dengan provider lokal |

**Batas implementasi.** Sesi server memakai Auth Emulator, ID cookie HttpOnly dan penyimpanan memori 15 menit. SSR dan sesi Axum belum diaktifkan untuk produksi. Tiap halaman berisi maksimal 48 kartu, filter dan pengurutan berlaku untuk halaman aktif. Foto eksternal diblokir dalam tes. Halaman transaksi dan Seller Center masih menggunakan render sisi klien. Pengukuran Core Web Vitals rilis dan pengujian visual dengan foto asli masih terbuka.

## Pembaruan Phase 1 • validasi lokal

T1–T6 di bagian 5 adalah temuan awal. Perubahan lokal menyamakan payload ongkir, menggabungkan kuantitas per SKU, menghitung biaya dari data server, memasukkan ongkir dan diskon dalam rincian Snap, dan menulis perubahan stok sekali per produk. Statistik dan penanda pemrosesan kini diperbarui dalam transaksi yang sama. Scheduler memeriksa ulang tiap order sebelum melepaskan stok. Indeks Firestore baru belum diterapkan ke produksi.

**Bukti** — [24 tes transaksi](../functions/tests/test_transactions.py) lulus pada emulator Firestore sementara demo-zarqa. Temuan awal yang berhasil direproduksi mencakup bobot 1 g untuk dua barang seberat 1.200 g, SKU duplikat melampaui stok, serta hanya varian terakhir yang berubah saat pembayaran atau pembatalan. Reservasi awal untuk dua SKU berbeda sudah digabungkan di kode lama. Kesalahan penimpaan terjadi di tahap pelepasan atau pemotongan stok.

| Skenario | Hasil yang diuji |
|---|---|
| 2 × Rp100.000, ongkir Rp15.000, voucher 10% | Jumlah rincian Snap dan total order sama-sama Rp195.000 |
| Dua varian masing-masing stok 1 | Reservasi 1 per varian, setelah lunas stok dan reservasi 0. Jika kedaluwarsa stok kembali tersedia 1 per varian |
| Dua pembeli memesan SKU terakhir | Satu pembeli berhasil pada masing-masing dari tiga putaran |
| Notifikasi berulang, scheduler bersamaan dengan pembayaran, timeout Snap | Tidak ada potongan kedua. Pembayaran terlambat atau Snap tanpa kepastian dicatat dalam payment_reconciliation |
| Reservasi habis, webhook pembayaran hilang atau pembayaran masih terbuka | Scheduler bertanya ke Midtrans lebih dulu. Lunas diterapkan sebagai pembayaran, pending ditahan dan dicek lagi tiap jam |

Jalankan dari root dengan JDK yang berfungsi, Python 3.12 lengkap dan dependensi development. Jangan gunakan emulator yang memuat data kerja. Pengujian mengosongkan kunci provider hanya pada proses tes. Handler dipanggil langsung tanpa lapisan HTTP Firebase.

```powershell
$env:GCLOUD_PROJECT="demo-zarqa"
.\node_modules\.bin\firebase.cmd emulators:exec --only firestore --project demo-zarqa "cd functions && venv\Scripts\python.exe -m pytest tests -q"
```

**Tes lintas aplikasi.** [Skrip Phase 1](../scripts/phase1.ps1) menjalankan Auth, Firestore dan Functions Emulator pada proyek demo-zarqa. Chrome headless mengakses kedua aplikasi pada lebar 390 px. Midtrans dan Biteship disimulasikan secara lokal, tanpa kunci provider. Notifikasi dikirim melalui HTTP ke handler emulator.

- Rust melalui keranjang dan pembayaran lunas. Uji memeriksa pelepasan reservasi, pengurangan stok, GMV dan jumlah order setelah notifikasi ulang.
- Rust melalui Beli Sekarang dan pembayaran kedaluwarsa. Stok tetap tersedia dan reservasi nol.
- Next.js melalui Beli Sekarang dan pembayaran ditolak. Stok tetap tersedia dan reservasi nol.
- 13 pemeriksaan Firestore Rules lulus. Panggilan endpoint pickup dan pengaturan role diperiksa untuk anonim, pelanggan, gudang dan owner sesuai cakupan [tes](../scripts/phase1-checkout.cjs). Pickup diuji memakai order kedaluwarsa, perubahan role memakai masukan kosong. Tes ini tidak mengubah hak akses.
- Kedua web mengirim total yang disetujui pembeli. Server menolak total berbeda sebelum menyimpan reservasi. Format [permintaan ongkir Biteship](https://biteship.com/en/docs/api/rates/retrieve) diuji tanpa jaringan menggunakan area asal dan tujuan serta nama, nilai, berat dan jumlah per item.

**Batas sebelum rilis** — Belum ada validasi provider nyata, termasuk [status Midtrans](https://docs.midtrans.com/reference/get-transaction-status), pickup dan label. Pertahankan simulasi lokal sesuai arahan pemilik. [Biteship mengenakan biaya untuk cek tarif dalam testing mode](https://help.biteship.com/hc/en-us/articles/58286997471513-Testing-Mode-Fee-Policy). Kunci checkout dipertahankan per tab dan payload saat respons gagal. Permintaan dari tab lain atau klien lama tidak dijamin memakai kunci yang sama. Sebelum melepas reservasi yang habis, `release_expired_reservations` memanggil [status transaksi Midtrans](https://docs.midtrans.com/reference/get-transaction-status) per `order_id`, maksimal 50 pesanan per run. Transaksi yang tidak ada atau berstatus expire, cancel, deny, failure melepas stok. Settlement, atau capture dengan fraud_status accept, diterapkan seperti webhook dengan pemeriksaan nominal. Pending, challenge, authorize, refund, nominal atau identitas yang tidak cocok tetap menahan stok, dicatat di `payment_reconciliation` beserta jumlah pengecekan, dan dicek ulang satu jam kemudian. Gangguan jaringan dicoba lagi di run berikutnya. Snap kini dibuat dengan [`expiry`](https://docs.midtrans.com/docs/snap-advanced-feature) yang berakhir 10 menit sebelum reservasi habis, sehingga pembayaran baru tidak masuk setelah stok dilepas. Di halaman Rekonsiliasi pembayaran, owner menutup setiap catatan dengan keterangan wajib lewat callable `resolve_payment_reconciliation`. Pesanan yang stoknya masih ditahan bisa dibatalkan dari sana; stok dan kuota voucher dilepas dalam transaksi yang sama dengan pelepasan reservasi biasa, dicatat di `processed_webhooks` sebagai `owner-release-<order>`. Catatan yang masih menahan stok tidak bisa sekadar ditutup, dan catatan tertutup terbuka lagi bila masalah yang sama tercatat ulang. Refund dan pembatalan transaksi Midtrans tetap dilakukan manual di dashboard Midtrans. API expire Midtrans belum dipakai karena status yang dapat di-expire tidak dijelaskan dokumentasinya. Selesaikan pengawasan antrean dan uji pemulihan sebelum produksi.

## 1. Kondisi awal dan batas bukti

Acuan kode lama adalah commit `de48201`. Ada 24 halaman Next.js, terdiri dari 15 halaman pelanggan dan 9 halaman staf. Periksa ulang jumlah dengan `git ls-files app` saat menambah rute. Aplikasi lama menggunakan React, Firebase Web SDK, Firebase Admin untuk sesi, serta Cloud Functions Python untuk operasi tepercaya.

Prototipe awal sebelum Phase 2 di [rust/](../rust/) menggunakan Leptos CSR, templat Maud dalam HTML yang dirender ulang, Axum sebagai server berkas, dan adaptor JS Firebase. Belum ada SSR, sesi server Rust, atau kesetaraan fitur penuh. Auth, Firestore, Storage, Functions dan aturan akses yang sudah ada tetap menjadi dasar. Python dipertahankan selama migrasi web. Keputusan memindahkan fungsi bisnis ke Rust dievaluasi terpisah.

| Bukti lokal | Hasil | Batas |
|---|---|---|
| Kompilasi native, WebAssembly dan bundel SDK | Berhasil | Build debug lokal |
| Tiga unit test | Lulus untuk filter katalog dan escaping, seleksi keranjang, klasifikasi role | Belum membuktikan Firestore Rules |
| Chrome headless 390 × 844 dengan emulator Auth dan Firestore | Login customer, lebar katalog, pilih SKU, tambah ke keranjang dan simpan alamat berhasil | Sepuluh produk seed, gambar eksternal diblokir, belum ada pengujian visual lintas perangkat |
| Checkout dan webhook | Kedua web lulus uji emulator lokal | Pengiriman fisik dan Seller Center penuh belum divalidasi |

Tidak tersedia angka konversi, volume order, biaya Firebase, margin riil, atau kecepatan operasional gudang. Semua target di bawah adalah usulan. Ukur kondisi awal sebelum menetapkan janji pertumbuhan atau biaya.

## 2. Riset Shopee dan penerapan di ZARQA

Riset perilaku menggunakan dokumentasi publik. Alur terdokumentasi dibedakan dari keputusan desain ZARQA. Belum ada observasi langsung terhadap transaksi akun Shopee atau sistem internalnya.

| Temuan publik | Keputusan desain ZARQA | Bukti penerimaan |
|---|---|---|
| [Checkout Shopee](https://help.shopee.co.id/portal/4/article/71961) memberi pilihan pembelian langsung dan keranjang, dengan pemilihan variasi | Satu pemilih warna, ukuran dan jumlah untuk dua tindakan. Beli langsung menyimpan niat beli terpisah | Beli SKU B ketika A tercentang hanya memesan B. A tetap ada setelah pembayaran maupun batal |
| [Pembelian gabungan](https://help.shopee.co.id/portal/4/article/73114) mendukung pemilihan item | Satu kelompok toko dengan pilihan per SKU dan total yang berubah saat pilihan berubah | Dua warna produk sama muncul sebagai dua baris. Hanya pilihan yang dikonfirmasi masuk order |
| [Voucher dan opsi pengiriman](https://help.shopee.co.id/portal/4/article/71961) muncul sebelum konfirmasi | Tampilkan nominal penghematan, minimum belanja, estimasi tiba, biaya dan total akhir. Promo harus benar-benar tersedia | Saat alamat berubah, tawaran ongkir lama tidak dapat dipakai tanpa konfirmasi ulang |
| [Pelacakan pesanan Shopee](https://help.shopee.co.id/portal/4/article/72518) membagi pesanan sesuai tahap | Gunakan tab Belum Bayar, Dikemas, Dikirim, Selesai, Dibatalkan, Pengembalian. Aktifkan tab terakhir setelah alur retur siap | Setiap pesanan muncul di satu tab utama, dengan aksi yang sah dan riwayat waktu |
| [Panduan Mass Upload Seller Centre](https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/002b8e90aa8f1d3332813c2be7212744/Fitur%20Mass%20Upload.pdf) menunjukkan pengelolaan katalog massal | Mulai dari editor varian visual. Tambahkan impor dengan pratinjau, validasi SKU duplikat dan hasil per baris | Baris gagal dapat dikoreksi tanpa menggandakan produk yang sudah masuk |

**Riset lanjutan sebelum pembekuan desain.** Bandingkan secara manual halaman publik mobile dan desktop untuk pencarian, filter, detail produk dan promo. Catat tanggal, ukuran layar, langkah, keadaan kosong dan pemulihan kesalahan. Uji tugas pembeli memilih ukuran lain setelah stok habis dan tugas gudang mencetak ulang label. Gunakan data uji ZARQA. Tidak diperlukan pemanggilan endpoint privat Shopee.

## 3. Spesifikasi pengalaman per kelompok rute

| Area | Rute | Target sebelum migrasi penuh |
|---|---|---|
| Penemuan | /, /kategori, /kategori/[slug], /search | Pencarian menonjol, kategori horizontal, banner kampanye terjadwal, kartu foto persegi, harga dan diskon valid, rating dan terjual. Filter ukuran, warna, harga, ketersediaan serta urutan. Kembali dari detail mempertahankan filter dan posisi gulir |
| Detail | /product/[id] | Galeri foto dan video, panduan ukuran pakaian, bahan, perawatan, stok tiap kombinasi, ulasan pembeli, estimasi kirim, favorit, tombol tetap di bawah di mobile dan panel tindakan di desktop |
| Identitas | /login, /register, /profile, /profile/addresses | Kembali ke produk atau keranjang setelah login, pemulihan akun, ubah profil, alamat utama, pilih wilayah dari daftar Biteship sehingga pembeli tidak perlu mengetahui ID wilayah |
| Retensi | /wishlist, /profile/vouchers | Hapus favorit langsung, status stok terbaru, daftar voucher yang dapat dipakai, alasan voucher gagal dan tautan ke produk yang relevan |
| Pembelian | /cart, /checkout | Kontrol jumlah, hapus eksplisit, pilih semua, ringkasan tetap terlihat, ongkir dan voucher dihitung ulang. Cegah klik ganda dan pulihkan pembayaran tanpa membuat order kedua |
| Purnajual | /orders, /orders/[id] | Tab status, tenggat bayar, lanjut bayar, riwayat resi, konfirmasi penerimaan, satu ulasan per produk per order, beli lagi. Retur manual tercatat sebelum otomasi |
| Penjualan | /seller/dashboard, /seller/orders, /seller/orders/[id], /seller/orders/print-awb | Antrean berdasarkan tenggat, filter, seleksi massal, pickup dengan hasil per order, cetak label resmi per pilihan, cetak ulang tanpa pickup kedua, rekonsiliasi |
| Katalog | /seller/products, /seller/products/new, /seller/products/[id]/edit | Unggah media ke Storage, validasi ukuran dan tipe, matriks SKU, bobot, harga pembanding, stok tersedia dan dipesan, HPP khusus owner |
| Pengelolaan | /seller/vouchers, /seller/users | Masa aktif zona waktu toko, kuota, batas potongan, catatan perubahan. Hanya owner mengubah role, cegah penghapusan owner terakhir |
| Rekonsiliasi | /seller/payments | Owner melihat 50 catatan `payment_reconciliation` terbaru beserta alasan, status Midtrans, jumlah pengecekan dan tautan pesanan. Hanya owner dapat membaca dan tidak ada klien yang dapat menulis. Penyelesaian, refund dan penandaan selesai masih dilakukan di luar aplikasi |

**Sistem desain.** Gunakan palet zamrud, gading dan emas ZARQA, jarak berbasis 4 px, angka rupiah konsisten dan foto produk sebagai fokus. Prioritaskan dua kolom di ponsel dan kisi adaptif desktop. Uji lebar 360, 390, 768 dan 1440 px. Pastikan fokus keyboard jelas, tombol nyaman disentuh, status tidak bergantung pada warna, dan panel tetap tidak menutupi konten. Setiap layar memiliki keadaan memuat, kosong, gagal, coba lagi dan berhasil. Stok, rating, diskon dan tenggat harus berasal dari data asli.

**Panduan ukuran.** Staf mengisi teks `sizeGuide` di form produk Seller Center, maksimal 2.000 karakter. Halaman produk Next.js dan prototipe Rust menampilkannya di bagian Panduan ukuran. Jika dikosongkan, kolom dihapus dan halaman kembali menjelaskan cara mengukur sesuai kategori. Firestore Rules menolak nilai selain teks atau lebih dari 2.000 karakter. Panduan masih berupa teks bebas, belum tabel terstruktur per ukuran.

**Ditunda** sampai ada bukti kebutuhan dan biaya operasional yang layak — koin, siaran langsung, iklan berbayar, rekomendasi personal, chat real-time, banyak penjual, escrow dan komisi. Untuk satu toko, dahulukan ukuran yang akurat, ongkir transparan dan kepastian pemenuhan.

## 4. Arsitektur tujuan

| Bagian | Pilihan sekarang | Langkah berikutnya |
|---|---|---|
| Web pembeli dan staf | Next.js dan TypeScript untuk halaman, formulir, dan interaksi | Gunakan kontrak Firebase yang sudah diuji. Bawa alur operasional teruji dari prototipe sesuai kebutuhan rilis. |
| Logika bisnis | Python di Firebase Functions untuk katalog administratif, akun, promosi, retur, kurir, dan pembayaran | Pusatkan validasi dan keputusan yang sering berubah di layanan Python. |
| Inti transaksi | Python menjalankan transaksi stok, checkout, dan harga. Firestore tetap menyimpan pesanan dan ledger. | Pisahkan pengukuran waktu komputasi dari waktu Firestore dan provider. Jika ada penghematan yang relevan bagi pembeli, uji modul Rust terkecil menggunakan fixture yang sama. |
| Prototipe Rust | Leptos dan Axum tersedia untuk tes, pratinjau, dan pembanding | Gunakan hasilnya untuk menguji keputusan desain serta kinerja. Kelanjutan migrasi UI penuh dihentikan. |

### Syarat mengaktifkan modul Rust

1. Ukur p50 dan p95 checkout pada skenario yang sama. Catat waktu komputasi harga, validasi SKU, baca dan commit Firestore, serta panggilan kurir dan pembayaran secara terpisah.
2. Jika waktu komputasi cukup besar, uji Rust pada satu aturan deterministik, seperti perhitungan harga atau perubahan stok. Bandingkan keluaran Python dan Rust untuk skenario sukses, batas nilai, retry, dan konkurensi.
3. Bandingkan biaya operasi dan latensi dari ujung ke ujung. Firestore tetap memakai satu penulis berwenang untuk setiap transisi stok, order, dan pembayaran. Uji modul calon dengan membandingkan keluaran tanpa menulis transaksi kedua.
4. Aktivasi bertahap melalui staging, ukur lagi, lalu verifikasi cara kembali ke implementasi Python sebelum mengalihkan trafik.

Gunakan indeks, cursor, dan batas baca untuk daftar. Jaga pemisahan data publik dan privat melalui Firebase Security Rules dan validasi peran di backend. Uji pengguna anonim, pembeli, gudang, dan owner. Ukur lokasi Firestore, latensi dari Indonesia dan beban jaringan sebelum memilih wilayah layanan baru.

## 5. Risiko transaksi yang harus diselesaikan dahulu

Temuan berasal dari pembacaan kode. Skenario kegagalan di bawah perlu direproduksi di emulator atau sandbox.

| ID | Bukti dan dampak | Perbaikan dan tes wajib |
|---|---|---|
| T1 | [Klien lama](../lib/functions/callable.ts) mengirim kode kurir tanpa harga dan menaruh district_id di shipping. [Handler](../functions/main.py) membaca destination_district_id di tingkat atas dan [validator](../functions/services/checkout_service.py) membandingkan harga. Kalkulasi awal memakai bobot produk, checkout membaca bobot varian | Samakan skema untuk kedua klien, gunakan fungsi bobot yang sama dan penawaran bertenggat. Rust sudah menyertakan harga dan ID tingkat atas. Uji tarif berbeda antarwilayah dan batas berat |
| T2 | Rincian [Snap](../functions/main.py) baru memuat produk sementara total juga memuat ongkir dan diskon. [Midtrans](https://docs.midtrans.com/reference/item-details-object) meminta jumlah rincian sama dengan total | Tambah baris ongkir dan diskon sesuai kontrak. Uji subtotal Rp200.000, ongkir Rp15.000 dan potongan Rp20.000 menghasilkan tagihan Rp195.000 |
| T3 | Reservasi disimpan per referensi produk. Dua SKU dalam produk yang sama berpotensi menimpa perubahan. [Webhook](../functions/services/webhook_ledger.py) juga memproses tiap baris dari snapshot awal | Kelompokkan per produk dan SKU, hitung sekali, tulis satu perubahan per produk. Uji dua varian, SKU berulang dan dua pembeli berebut satu stok. Selalu 0 ≤ reserved ≤ stock |
| T4 | Tarif eksternal diminta dalam transaksi yang [dapat diulang Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions). Order tersimpan sebelum pembuatan Snap selesai | Ambil tarif di luar transaksi, validasi ulang versi keranjang dan harga. Simpan kunci permintaan stabil per percobaan. Uji timeout setelah order dibuat, ulangi tanpa reservasi kedua |
| T5 | Handler webhook mengembalikan sukses meski penyimpanan gagal. Mode mock menerima signature apa pun. [Panduan Midtrans](https://docs.midtrans.com/docs/https-notification-webhooks) menjelaskan verifikasi dan pengiriman ulang | Pisahkan mock, verifikasi identitas transaksi, jumlah, status dan hasil pemeriksaan risiko. Simpan event secara tahan gagal sebelum respons sukses. Tangani duplikat, urutan terbalik, kegagalan sementara dan pembayaran terlambat lewat rekonsiliasi |
| T6 | Scheduler pelepasan stok perlu diuji terhadap cara pemanggilan transaksi dan urutan baca/tulis. [Agregasi](../functions/services/stats_service.py) menggunakan increment sementara [event Firebase](https://firebase.google.com/docs/functions/firestore-events) bisa berulang | Transaksi terpisah per order, seluruh baca sebelum tulis. Catat setiap agregasi berdasarkan order dan jenis transisi. Uji scheduler bersamaan dengan settlement serta pengiriman event dua kali |
| T7 | Pickup menerima order paid. Konfirmasi pelanggan membutuhkan delivered. Belum ditemukan jalur lengkap pembaruan status logistik | Kunci pickup per order dan simpan ID provider. Petakan [status Biteship](https://biteship.com/en/docs/api/trackings/status), sinkronkan dengan verifikasi server dan polling pemulihan. Uji pickup ganda, gagal kirim, kembali ke asal dan cetak ulang. Status kini dinormalkan dari camelCase maupun snake_case karena [dokumentasi status](https://biteship.com/en/docs/api/trackings/status) memakai keduanya. Setiap perubahan status dicatat di `shipping.history` (20 terakhir, waktu dari ZARQA, bukan dari kurir). Web Next.js menampilkan label status yang sama dengan prototipe Rust, riwayat untuk pembeli dan staf, serta penanda Perlu tindakan untuk tertahan, kurir tidak ditemukan, sedang kembali, kembali, ditolak dan dimusnahkan. Setelah kurir melaporkan returned, rejected atau cancelled, owner dapat memilih Kirim ulang di Seller Center. Kiriman lama disimpan di `previous_shipments`, pesanan kembali siap pickup, dan reference Biteship diberi akhiran `-R1`, `-R2` dan seterusnya, maksimal lima kali. Owner juga dapat memilih Batalkan untuk refund, satu-satunya pilihan bila paket disposed. Pengembalian dana dan stok barang yang kembali masih dicatat manual |
| T8 | Nilai internal bernama `net_profit` masih dihitung dari subtotal barang dikurangi HPP. Dashboard kini melabelinya sesuai rumus dan menjelaskan tanggal UTC serta biaya yang belum masuk | Bedakan nilai barang, uang ditagih, ongkir, diskon toko, biaya provider, retur dan HPP. Sepakati definisi margin dengan owner sebelum menampilkan laba bersih |

**Aturan siklus pesanan.** Pisahkan status pembayaran, pengiriman dan pesanan. Saat menunggu pembayaran, stok hanya dipesan. Saat lunas, kurangi stok dan reservasi tepat satu kali. Saat batal sebelum bayar, lepas reservasi. Saat status provider bertentangan, tahan pemenuhan dan masukkan ke antrean pemeriksaan. Refund tidak otomatis menambah stok sampai barang diperiksa. Satu sistem bertanggung jawab atas setiap transisi selama perpindahan web.

## 6. Tahapan dan syarat kelulusan

Tahapan 0 sampai 4 mencatat pekerjaan dan syarat fitur yang masih berlaku. Arah arsitektur di bagian 4 memandu pekerjaan lanjutan. Durasi ditetapkan berdasarkan hasil pengujian dan kapasitas tim.

| Tahap | Hasil kerja | Syarat lanjut |
|---|---|---|
| 0 • Baseline | Bekukan daftar rute, rekam alur lama, sediakan emulator bersih dan fixture lintas bahasa | Build dan pengujian dapat diulang dari checkout bersih tanpa kredensial produksi |
| 1 • Integritas transaksi | T1–T6, perbaikan reservasi, kontrak Snap, webhook dan pemulihan | Skenario sukses, gagal, konkurensi, retry dan kedaluwarsa lulus. Tidak ada selisih stok atau pembayaran ganda |
| 2 • Fondasi Rust (dikeluarkan dari Grandplan 1) | Modul bertipe, desain responsif, sesi privat, SSR katalog, pencarian dan media | Katalog terbaca sebelum WASM aktif, semua role diuji dan akses silang ditolak |
| 3 • Pembelian | Dua jalur beli, alamat, voucher, ongkir, Snap sandbox, histori dan ulasan | Customer menyelesaikan dua jalur dari ponsel dan dapat melanjutkan pembayaran setelah menutup halaman |
| 4 • Operasional | T7–T8, label, pelacakan, retur, akses staf, impor dan laporan | Gudang memproses beberapa order dan mencetak ulang label tanpa pesanan kurir ganda. Owner dapat mencocokkan laporan dengan ledger |
| 5 • Peralihan | Uji regresi seluruh rute, pemantauan, peluncuran terbatas dan latihan rollback | Tidak ada isu kritis terbuka. Stok, pembayaran dan hak akses konsisten sepanjang siklus order dan kedaluwarsa |
| 6 • Optimasi | Eksperimen pencarian, rekomendasi, promosi dan retensi berdasarkan data | Ada ukuran awal, hipotesis, metrik keberhasilan dan batas dampak margin untuk setiap eksperimen |

### Sprint pertama yang disarankan

1. Tambahkan kontrak checkout bersama dan tes yang menunjukkan kegagalan T1–T3 sebelum mengubah implementasi.
2. Buat emulator Functions terisolasi dengan adaptor palsu yang dijamin tidak mengirim permintaan provider. Pisahkan dari berkas kunci lokal yang sudah ada.
3. Perbaiki bobot, aritmetika rupiah, perubahan banyak SKU serta konsistensi dua klien. Tambahkan tes untuk produk nonaktif, kuantitas tidak valid dan voucher kedaluwarsa.
4. Tambahkan kunci permintaan, pemulihan Snap dan penanganan event berulang. Jalankan simulasi pembayaran tepat di batas kedaluwarsa.
5. Demonstrasikan satu order berisi dua varian dengan voucher, lalu satu order gagal. Lampirkan bukti stok awal dan akhir, total tagihan dan jumlah event. Tahan perluasan fitur sampai hasil konsisten.

## 7. Ukuran keberhasilan dan kendali rilis

| Pertanyaan | Metrik | Tindakan |
|---|---|---|
| Di mana pembeli berhenti? | Sesi detail → pilih variasi → mulai checkout → pesan → lunas. Pisahkan beli langsung dan keranjang | Catat alasan stok, voucher, ongkir dan pembayaran gagal tanpa alamat, email atau nomor telepon |
| Apakah web cukup cepat? | Target [Core Web Vitals](https://web.dev/articles/defining-core-web-vitals-thresholds?hl=en) p75 per perangkat, LCP ≤ 2,5 detik, INP ≤ 200 ms, CLS ≤ 0,1 | Ukur versi lama dan baru dengan data dan jaringan yang sebanding. Pisahkan hasil lab dan lapangan |
| Apakah order benar? | Selisih total, stok negatif, pembayaran ganda, pickup ganda, event gagal diproses | Target nol anomali transaksi. Bekukan alih trafik jika ditemukan satu kasus terkonfirmasi |
| Apakah operasi membaik? | Waktu lunas hingga siap kirim, jumlah pickup gagal, lama retur, selisih laporan | Tinjau harian bersama gudang dan owner. Hitung biaya baca Firestore, egress media dan biaya fungsi per order lunas |

**Peralihan.** Jalankan versi rilis Next.js dan fungsi Python pada resource staging khusus di `zarqa-erp-system`, setelah seluruh klien dan trigger diarahkan ke database `zarqa-staging`. Pertahankan ID dokumen dan URL. Uji kompatibilitas setiap perubahan data, mulai dari staf internal sampai alur pembayaran pembeli. Modul Rust calon boleh membandingkan hasil dari permintaan yang sama dengan akses baca. Satu jalur berwenang memproses webhook dan menulis transaksi.

**Pemulihan.** Kembalikan versi aplikasi atau penulis transaksi terakhir yang sudah terverifikasi jika transaksi, akses, atau stok menyimpang. Pertahankan penerimaan webhook dan rekonsiliasi semua order yang sudah terbentuk. Jangan mengembalikan snapshot database lama di atas pesanan baru. Hapus aplikasi lama hanya setelah uji rollback, rekonsiliasi, dan persetujuan pemilik proyek.

**Keputusan bisnis yang masih terbuka.** Konfirmasi jumlah gudang, definisi laba dan zona waktu laporan, batas pembayaran, kebijakan retur, tanggung jawab subsidi ongkir dan kebutuhan integrasi kanal lain. Dukungan banyak penjual memerlukan pemisahan kepemilikan produk, pesanan, dana dan hak akses sejak awal tahap terkait.


### Progres tahap 3 — buku alamat

Alur alamat dan perhitungan ulang checkout untuk keranjang dan beli langsung lulus pengujian di memori dan lewat Chrome dengan Firebase Emulator. Pemilihan kecamatan dari direktori wilayah asli masih tertunda. Lihat [panduan pengujian lokal](../rust/README.md#buku-alamat-dan-checkout).

### Progres tahap 4 — riwayat pesanan pembeli

Rust menampilkan daftar pesanan terbaru, filter status, detail pembayaran, alamat, kurir dan resi dari Firestore. Halaman detail mengikuti pembaruan status pembayaran, pengiriman, dan resi dari Firestore saat halaman terbuka. Pembaruan menggunakan data dari snapshot Firebase. Tes Chrome memeriksa perubahan status dan resi simulasi tanpa pembacaan ulang lewat getDoc. Riwayat pembeli memakai filter Firestore dan cursor yang menyertakan waktu pembuatan serta ID dokumen. Satu permintaan menampilkan sampai 20 pesanan dan mengambil maksimal satu dokumen tambahan untuk menentukan tautan berikutnya. Filter yang memakai status memerlukan indeks `userId + status + createdAt` dari `firestore.indexes.json`. Pastikan indeks aktif di staging sebelum merilis halaman. Order lama dengan tipe angka tetap bisa dibuka melalui pagination, dengan urutan lintas tipe mengikuti Firestore. Sinkronisasi status dari kurir tersedia lewat webhook. Pengajuan dan peninjauan retur tersedia secara lokal.

Pada web pembeli, tab **Disiapkan** mencakup status `paid` dan `processing`, sedangkan **Dikirim** hanya `shipped`; keduanya memakai indeks status yang sudah ada. Detail pesanan kini membedakan loading, ID tidak valid, data tidak ditemukan, dan kegagalan baca; kegagalan konfirmasi selesai juga ditampilkan kepada pembeli. Suite browser rilis penuh memuat skenario tab yang tidak mencampur kedua status. Validasi rilis staging masih terbuka.

### Sinkronisasi pengiriman

Webhook `biteship_webhook` menerima `order.status` dan `order.waybill_id` untuk order yang sudah terhubung melalui `shipping.biteship_order_id`. Simpan `BITESHIP_WEBHOOK_SECRET` pada environment backend dan gunakan header `X-Zarqa-Biteship-Secret` pada pengaturan webhook Biteship. Gunakan rahasia terpisah di staging dan produksi. Aktifkan pengiriman ulang dari dashboard untuk kegagalan sementara.

Backend memakai notifikasi sebagai pemicu dan memeriksa status terkini lewat API resmi untuk kiriman asli. Notifikasi berulang dengan status dan resi yang sama dilewati. Transaksi Firestore menjaga perubahan bersamaan dan menolak kemunduran status. Pengiriman dibatalkan atau kembali ke pengirim tidak otomatis mengubah pembayaran atau membuat refund. Status dan resi muncul melalui pembaruan Firestore pada halaman pembeli.

Pengaturan dashboard, kompatibilitas pickup asli, dan rekonsiliasi kiriman yang kehilangan notifikasi masih harus diverifikasi sebelum produksi.

### Pickup gudang dan pencegahan kiriman ganda

Firestore mencatat klaim pickup sebelum backend menghubungi Biteship. Satu permintaan pembuatan order mengajukan pickup. Respons Biteship memberi ID kiriman yang disimpan untuk menautkan webhook dan pemeriksaan lanjutan. Permintaan ganda mengembalikan booking yang sudah ada atau status bahwa permintaan sedang diproses. Tes emulator memicu pickup bersamaan dari akun owner dan gudang.

Jika penyedia tidak memberi hasil yang pasti, pertahankan klaim dan tandai untuk pemeriksaan. Setelah satu menit staf boleh menekan Atur Pengiriman lagi: Biteship menerima setiap `reference_id` satu kali, dan pengulangan menghasilkan kiriman yang sudah ada. Penolakan dengan [kode yang jelas](https://biteship.com/en/docs/api/orders/error) melepas klaim, disimpan di `shipping.pickup_error`, dan ditampilkan ke staf. Staf mengecek dashboard kurir menggunakan ID kiriman yang sudah tersimpan jika tersedia. Klaim yang tertinggal karena proses terputus juga memerlukan pemeriksaan sebelum pengiriman baru dibuat. Kontrak pickup sudah diuji dengan respons HTTP tiruan. Pengujian Biteship asli di staging dan pemulihan klaim yang tidak memiliki ID kiriman masih tertunda.

### Pemulihan status kiriman

Operasional dapat menekan **Cek status kurir** di detail pesanan Seller Center Rust setelah ID Biteship tersimpan. Fungsi dapat dipakai owner dan staf gudang. Backend membaca kiriman melalui API Biteship dan memakai aturan transisi yang sama dengan webhook. Pengecekan dibatasi sekali per 30 detik per pesanan. Proses ini tidak membuat kiriman, menjadwalkan pickup, atau membuka ulang klaim yang masih harus diperiksa.

Pengujian menggunakan respons kurir simulasi pada Firebase Emulator. Validasi pengiriman asli di staging masih tertunda.

### Pemulihan terjadwal

Job `recover_shipping_status` memeriksa maksimal delapan kiriman jatuh tempo per eksekusi. Firestore memajukan jadwal sebelum permintaan API agar job yang tumpang tindih tidak memeriksa kiriman yang sama sekaligus. Kiriman aktif diperiksa paling cepat satu jam kemudian. Kiriman selesai atau batal keluar dari antrean. Pickup baru, webhook yang mengubah status, dan pemeriksaan manual dapat memasukkan kiriman aktif ke antrean. Kiriman lama tanpa jadwal masuk setelah dicek manual atau menerima pembaruan status.

Aktifkan polling provider hanya dengan `BITESHIP_AUTO_RECONCILE=true` setelah uji staging dan penilaian kuota. Tes lokal menjalankan pemroses job dengan Firestore Emulator dan respons kurir simulasi.

### Pemeriksaan rilis dan ukuran aset

`scripts/release-check.ps1` memeriksa TypeScript dan Rust, membuat build rilis, lalu menjalankan suite Chrome dan Firebase Emulator terisolasi. Laporan lokal berada di `.rust-local/e2e/release-metrics.json`. Ukuran aset diukur dari respons HTTP Axum. Waktu katalog dan checkout merupakan sampel lokal untuk pembanding awal. Target Core Web Vitals dan biaya baca produksi memerlukan pengukuran staging dan lapangan.

Build rilis menyediakan aset WASM dan JavaScript yang sudah dikompresi. Axum melayani gzip sesuai header klien dan tetap menyediakan berkas asli. Tes rilis membandingkan isi kedua respons dan menjalankan alur pembelian dengan aset terkompresi. Gunakan `rust/build.ps1 -Release` untuk membuat build rilis di luar pemeriksaan demo.

Baseline lokal build rilis. Tiga aset inti berukuran total 3.013.308 byte dan dikirim sebagai 585.841 byte dengan gzip, turun 80,6%. Median hidrasi katalog adalah 131 ms dari tiga navigasi Chrome. Satu checkout simulasi memerlukan 846 ms dari klik bayar sampai detail pesanan tampil. Hasil ini diukur di satu PC dengan Firebase Emulator.

### Kesiapan SSR staging dan uji beban lokal

Katalog, pencarian, dan detail produk Axum memakai endpoint emulator di mode lokal dan HTTPS Firestore di mode staging. Mode staging memakai pembacaan publik sesuai Security Rules. Bundel dan server berbagi ID proyek yang sama. Berkas konfigurasi terpisah dan pemeriksaan ID proyek mengurangi risiko membangun bundel staging dengan proyek default.

Pemeriksaan rilis membuat laporan beban untuk empat rute SSR dengan 8 dan 24 permintaan paralel. Ini mengukur HTTP dan pembacaan lokal setelah pemanasan. Kapasitas produksi, indeks aktif, dan alur pembayaran serta pengiriman dengan provider asli perlu diuji pada resource staging yang terisolasi.

### Kontrak pickup Biteship

Pickup standar memakai [Create Order](https://biteship.com/en/docs/api/orders/create) dengan `delivery_type=now` dan metode pengambilan `pickup`. Format permintaan berisi kontak dan alamat gudang, penerima, area tujuan, kode kurir dan layanan, serta SKU, nilai, jumlah, dan berat per item. ID ZARQA dikirim sebagai `reference_id` untuk membantu penelusuran. Checkout baru menyimpan berat yang divalidasi server saat transaksi. Pesanan lama tanpa berat, layanan tanpa pickup, atau alamat yang belum lengkap perlu diperiksa staf sebelum diproses.

Untuk staging pengiriman, siapkan kunci testing Biteship dan isi `BITESHIP_ORIGIN_CONTACT_NAME`, `BITESHIP_ORIGIN_CONTACT_PHONE`, `BITESHIP_ORIGIN_ADDRESS`, dan `BITESHIP_ORIGIN_DISTRICT_ID` pada pengaturan backend. Untuk pickup asli, area simulasi dan konfigurasi gudang kosong ditolak. Uji konfigurasi gudang, respons pickup, dan webhook pada resource staging khusus sebelum mengaktifkan pickup produksi.

### Cetak ulang label kurir

Seller Center Rust membuka label untuk satu pesanan yang dipilih dari halaman detail. Pratinjau internal mengambil satu pesanan dan menampilkan resi, kurir, dan alamat. Bukti cetak tidak menampilkan kontrol Seller Center. Label resmi menggunakan [Get Shipping Labels](https://biteship.com/en/docs/api/shipping_labels/retrieve) untuk ID kiriman yang sudah tercatat. Owner dan staf gudang dapat memilih A4, 8 × 10 cm, atau 10 × 15 cm. Pengambilan PDF tidak mengirim permintaan pickup dan URL file tidak disimpan ke Firestore.

API label memerlukan paket Grow atau lebih tinggi. Jika paket tidak mendukungnya, label dapat diunduh dari dashboard Biteship. Tes browser memakai mode simulasi, dan kontrak PDF diuji dengan respons HTTP tiruan. PDF Biteship asli masih perlu divalidasi di staging. Pratinjau internal massal dan pengajuan PDF resmi gabungan tersedia. Pengujian PDF gabungan dengan kiriman live masih terbuka.

### Pratinjau cetak massal

Daftar pesanan staf memakai cursor Firestore dan menampilkan maksimal 20 pesanan per halaman. Staf dapat memilih pesanan dengan resi dan membuka satu pratinjau cetak. Pratinjau membaca hanya ID yang dipilih, menghapus pengulangan, memeriksa ulang kelayakan cetak, dan menampilkan jumlah pesanan yang dilewati. Browser mencetak satu label internal per halaman. PDF resmi dapat diminta dari halaman label tiap pesanan.

### PDF resmi gabungan

Owner dan staf gudang dapat mengajukan satu PDF resmi untuk 2 sampai 20 pesanan pilihan. ZARQA menggunakan [Create Bulk Shipping Labels](https://biteship.com/en/docs/api/shipping_labels/create_bulk) dan [Get Bulk Shipping Labels](https://biteship.com/en/docs/api/shipping_labels/retrieve_bulk). Pengajuan dengan kumpulan kiriman dan ukuran kertas yang sama memakai ulang job. Rute pratinjau menyimpan ID job sehingga status bisa diperiksa lagi setelah halaman dimuat ulang.

Pengecekan status dibatasi satu kali per 10 detik per job. Backend memastikan job terkait dengan pilihan yang dibuka dan memeriksa ulang ID kiriman serta resi. Jika hanya sebagian label berhasil, staf melihat jumlah yang tersedia. Firestore menyimpan metadata job privat untuk Cloud Functions. Tautan PDF tidak disimpan.

PDF gabungan Biteship memerlukan paket Grow atau lebih tinggi dan kiriman live. Pengujian lokal memakai provider tiruan, termasuk pengajuan ulang, pemulihan setelah muat ulang, pembatasan pengecekan, dan hasil parsial. Uji PDF resmi memerlukan kiriman live yang sudah ada dan dapat dipakai untuk validasi terbatas.

### Pengajuan dan peninjauan retur

Pembeli bisa mengajukan satu retur per pesanan setelah barang diterima. Firestore menyimpan pengajuan secara atomik bersama ringkasan pada pesanan. Pengajuan ulang memakai catatan yang sudah ada. Staf gudang bisa melihat antrean dan membaca alasan pembeli, sedangkan owner memutuskan serta menyampaikan langkah berikutnya. Keputusan dan pesan owner tampil langsung pada detail pesanan pembeli.

Tahap ini menangani pengajuan untuk satu pesanan. Batas waktu retur, pengembalian per item, pembuatan label pengiriman balik, refund, dan penyesuaian stok masih memerlukan keputusan operasional. Tes menggunakan Firebase Emulator, dan indeks antrean retur perlu diaktifkan di staging.

### Pengiriman balik dan pemeriksaan retur

Setelah owner menyetujui pengajuan, pembeli mencatat kurir dan resi pengembalian. Status tersebut mencatat informasi pembeli. Staf gudang mengonfirmasi penerimaan paket secara terpisah setelah paket tiba. Staf kemudian mencatat hasil pemeriksaan dan pesan untuk pembeli. Jika hasil perlu ditinjau oleh owner, pengajuan tetap terlihat pada antrean aktif.

Transaksi Firestore menjaga urutan status dan mengabaikan pengiriman ulang data yang sama. Penerimaan dan pemeriksaan mencatat waktu serta petugas. Data pengiriman awal, pembayaran, dan stok tidak diubah oleh langkah retur ini.

### Tindak lanjut owner dan draf refund

Setelah pemeriksaan barang, owner dapat menutup retur dengan pesan untuk pembeli atau menyiapkan draf refund. Server memeriksa bahwa nominal berupa rupiah bulat positif, pesanan masih lunas, dan nominal tidak melebihi total pembayaran. Draf dapat ditarik. Catatan dan nominal draf disimpan pada dokumen privat owner. Pembeli melihat status tindak lanjut dan pesan penutupan.

Draf ini tidak menghubungi provider pembayaran, mencatat uang keluar, atau mengubah stok. Refund aktual dan pengecekan sisa pembayaran setelah refund parsial masih membutuhkan kebijakan serta uji staging.

### Keputusan stok barang retur

Owner dapat mengembalikan barang yang layak dijual ke stok setelah paket diterima dan diperiksa. Owner memilih jumlah per SKU dari pesanan awal atau mencatat bahwa barang tidak dikembalikan ke stok. Server menolak jumlah yang melebihi barang yang dibeli. Produk dan varian harus masih ada di katalog. Barang yang tidak dipilih tetap berada di luar stok jual.

Satu transaksi memperbarui stok SKU terpilih dan menyimpan catatan keputusan privat. Pengiriman ulang keputusan yang sama tidak menambah stok lagi. Perubahan tidak menyentuh reservasi, pembayaran, atau status yang dilihat pembeli. Keputusan stok hanya dicatat sekali per retur. Koreksi stok setelah keputusan memerlukan alur terpisah.

### Pemeriksaan transisi dan optimasi Next.js

Jalur Next.js memakai callable Python untuk pengajuan retur, penerimaan, pemeriksaan, draf refund, keputusan stok, dan permintaan PDF kurir tunggal maupun gabungan. Pemeriksaan rilis membangun Next.js dan prototipe Rust pada proyek demo Firebase. Tes regresi membuka di Rust hasil retur yang sudah ditulis dari Next.js untuk memeriksa kompatibilitas baca. Alih trafik dan rollback pada hosting staging masih terbuka.

Jalankan `node scripts/staging-preflight.cjs` sebelum validasi staging. Staging memakai proyek `zarqa-erp-system` dengan Firestore bernama `zarqa-staging` dan bucket `zarqa-erp-system-staging`. Pemeriksaan menolak target database default, bucket lain, dan konfigurasi deploy yang memuat Functions atau resource proyek lain. Setelah target tersedia, validasi indeks Firestore, konfigurasi webhook, dan jadwal pemulihan. Gunakan kredensial testing provider sesuai cakupan paket dan lingkungan masing-masing.

Checkout sekarang mengelompokkan pembacaan produk dan biaya di Firestore. Firestore tetap menghitung pembacaan per dokumen, sehingga penggabungan ini mengurangi perjalanan jaringan tanpa mengubah jumlah dokumen yang dibutuhkan pada checkout berhasil. Perbandingan lokal memakai empat produk per permintaan, satu percobaan pemanasan, lalu masing-masing enam permintaan pada paralel 1 dan 3. Provider disimulasikan dan pengukuran Windows tidak mewakili latensi jaringan Indonesia.

Pengukuran menyimpan waktu respons browser serta pengukuran callable pada `.rust-local/e2e/release-metrics.json` dan `.rust-local/e2e/checkout-metrics.json`. Aktifkan `ZARQA_CHECKOUT_TIMINGS=true` untuk log durasi per tahap di staging, dengan jumlah sampel yang sesuai. Log tidak memuat ID, identitas, atau isi keranjang. Eksperimen pencarian, rekomendasi, dan konversi pelanggan masih menunggu baseline dari staging atau trafik rilis terbatas.

#### Pembanding checkout lokal sebelum dan sesudah penggabungan baca

| Sampel keranjang empat produk | Sebelum | Sesudah |
|---|---:|---:|
| Serial, median respons callable | 33,60 ms | 23,16 ms |
| Serial, median tahap katalog dan paket | 4,68 ms | 2,12 ms |
| Serial, median transaksi Firestore | 16,44 ms | 8,69 ms |
| Paralel 3, median respons callable | 39,77 ms | 31,33 ms |

Hasil berasal dari `.rust-local/e2e/checkout-metrics-before-batch.json` dan `.rust-local/e2e/checkout-metrics-after-batch.json`. Sampel paralel memiliki ekor latensi yang lebar dan belum cukup untuk memperkirakan p95 produksi. Provider masih tiruan. Untuk situasi yang diuji, gabungkan pembacaan Firestore dahulu dan pertahankan Python sebagai penulis transaksi. Evaluasi Rust saat profil staging menunjukkan komputasi lokal menjadi hambatan.

### Riwayat pesanan Next.js dan pemeriksaan CI

Next.js memuat riwayat pembeli dengan cursor, maksimal 20 pesanan untuk ditampilkan dan satu dokumen tambahan untuk navigasi. Filter diterapkan di Firestore, termasuk pembayaran tertunda dan retur. Filter serta cursor disimpan di URL. Next.js dan prototipe Rust memakai fungsi cursor yang sama agar urutan konsisten saat beberapa pesanan memiliki waktu pembuatan identik. Indeks pembayaran tertunda dan retur perlu diaktifkan dan divalidasi di staging.

Workflow `.github/workflows/verify.yml` menjalankan pemeriksaan rilis di GitHub Actions pada pull request, push ke cabang utama, atau ketika dipicu manual. Workflow memakai `demo-zarqa`, izin baca isi repo, dan mengunggah laporan pengukuran demo. Setelah workflow aktif, jadikan pemeriksaan tersebut syarat merge. Jalur staging dan produksi akan dipicu dari CI setelah proyek, identitas deployment, dan target hosting tersedia. Deploy staging harus lolos preflight target sebelum backend, aturan, atau indeks dipublikasikan.

### Produk serupa dan deploy backend staging

Detail produk Next.js mengambil maksimal lima produk aktif dari kategori yang sama berdasarkan waktu pembuatan. Setelah produk yang sedang dibuka dikeluarkan, halaman menampilkan maksimal empat rekomendasi. Indeks gabungan kategori perlu berstatus siap di staging sebelum perubahan halaman dipublikasikan. Pencarian dan katalog utama masih mengambil daftar produk aktif secara terpisah.

Workflow manual `.github/workflows/deploy-staging.yml` mengambil versi dari cabang default, menjalankan pemeriksaan rilis, lalu memeriksa target sebelum meminta identitas Google. Environment GitHub `staging` dibatasi ke cabang default. Variabel `FIREBASE_STAGING_PROJECT=zarqa-erp-system`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT` sudah diset. Pool OIDC dan service account khusus staging sudah dibuat, dengan kondisi repo ID, branch `main`, dan environment `staging`. Database `zarqa-staging` dan bucket `zarqa-erp-system-staging` dibuat pada 19 Desember 2026 dan diverifikasi di region `asia-southeast2`. Service account diberi `roles/datastore.indexAdmin` dengan kondisi resource database staging serta izin baca `roles/serviceusage.serviceUsageViewer` yang dibutuhkan Firebase CLI. Workflow pada merge commit `5f94bd4` lulus pada attempt kedua dan menerbitkan 10 indeks ke database staging. Pemeriksaan cloud berikutnya menunjukkan seluruh 10 indeks berstatus `READY`.

Workflow indeks hanya menerbitkan indeks ke database `zarqa-staging` melalui `firebase.staging-indexes.json`. Setelah persetujuan khusus pemilik project, role kustom Firebase Rules tingkat project diberikan ke service account staging. Workflow Rules manual memakai `firebase.staging-rules.json` dan berhasil menerbitkan release Firestore `zarqa-staging` serta bucket `zarqa-erp-system-staging` pada 19 Desember 2026; postcheck kedua release lulus. RTDB belum dipakai oleh kode ZARQA ini sehingga belum perlu instance baru. Auth tetap resource tingkat proyek dan memerlukan pembatasan akun uji; tenant Identity Platform menjadi opsi jika pengguna staging perlu terpisah sepenuhnya. Sebelum transaksi staging diaktifkan, fungsi Python perlu nama dan codebase khusus, klien Firestore yang menunjuk database staging, trigger yang menunjuk database staging, rahasia provider testing, serta uji bahwa tidak ada penulisan ke database default. Jangan jalankan rollout App Hosting sampai seluruh jalur ini siap.

### Rollout Next.js ke staging

App Hosting staging memerlukan backend khusus yang tertaut ke Web App ZARQA, konfigurasi database `zarqa-staging` dan bucket `zarqa-erp-system-staging`, serta rollout otomatis dimatikan. Klien Next.js sudah mendukung ID database bernama. Rollout web dari CI ditunda sampai Functions staging terisolasi dan seluruh jalur checkout memakai resource staging. Saat itu, verifikasi backend, indeks aktif, HTTP storefront, dan transaksi simulasi sebelum mengalihkan trafik uji.

Jika smoke test web gagal setelah rollout, baca status build dan log App Hosting. Kembalikan versi web melalui riwayat rollout App Hosting ke build staging terakhir yang sehat. Periksa layanan Python dan aturan Firebase yang sudah terbit sebelum mengulang rilis.

### Konsistensi keranjang Next.js

Keranjang dan badge navigasi berbagi satu sumber data realtime di layout pelanggan. Operasi tambah, ubah jumlah, pilih dan hapus membaca keranjang terbaru di dalam transaksi Firestore. Tombol Beli Lagi menambahkan semua baris pesanan dalam satu transaksi. Baris dicocokkan dengan ID produk dan SKU.

Checkout mengurangi jumlah yang dipesan dari isi keranjang setelah order dibuat. Tambahan jumlah dari tab lain dan produk yang tidak dipesan tetap tersimpan. Jika pembaruan keranjang gagal setelah order dibuat, langkah pembayaran tetap tersedia. Transaksi keranjang memerlukan koneksi dan hak tulis akun pembeli. Pengujian Chrome menggunakan dua tab dan provider simulasi di Firebase Emulator.

### Ongkir dan voucher saat checkout berubah

Voucher opsional dapat memiliki `usageLimit`. Checkout memesan satu jatah pada dokumen voucher dalam transaksi yang sama dengan reservasi stok dan pembuatan order. Webhook pembayaran yang pertama memindahkan jatah dipesan menjadi terpakai bila lunas, atau melepaskannya bila gagal/kedaluwarsa; webhook ulang tidak mengubah hitungan. Seller melihat jatah tersisa, terpakai, dan dipesan. Voucher yang pernah dipakai atau masih dipesan tidak dapat dihapus melalui klien; nonaktifkan untuk menghentikan pemakaian baru. Kuota ini memakai satu dokumen per voucher, sehingga batas throughput kampanye besar harus diukur sebelum flash sale skala tinggi. Batas margin dan aturan gabungan promosi masih memerlukan rancangan tersendiri.

Checkout Next.js mengaitkan opsi kurir dengan akun pembeli, alamat tujuan, SKU, dan jumlah barang. Pergantian alamat atau isi pesanan membatalkan pilihan sebelumnya dan mengabaikan respons ongkir yang terlambat. Tombol bayar tersedia setelah pembeli memilih kurir untuk pesanan yang sedang tampil. Jika Python menemukan perubahan tarif atau layanan saat konfirmasi, pembeli kembali ke langkah cek ongkir sambil mempertahankan alamat dan pilihan voucher.

Voucher terpilih mengikuti data Firestore. Persentase dibulatkan ke bawah dalam rupiah, sesuai perhitungan Python. Tes browser memakai alamat, stok, kurir dan pembayaran simulasi, termasuk pergantian alamat saat permintaan berjalan dan perubahan isi keranjang dari tab lain.

### Harga dan stok terbaru sebelum pembayaran

Next.js memakai katalog Firestore untuk harga, berat paket dan stok varian pada checkout keranjang maupun Beli Sekarang. Listener dibatasi ke ID produk terpilih, dengan maksimal 30 ID per query. Harga dari pesanan lama tetap bisa dibaca di riwayat. Pembeli melihat harga katalog jika membeli ulang, dan checkout memberi tanda jika harga di keranjang sudah berubah.

Perubahan harga dan informasi paket membatalkan ongkir lama. Stok tidak cukup, varian hilang, atau produk nonaktif mencegah cek ongkir dan pembayaran sampai isi pesanan disesuaikan. Transaksi Python memeriksa ulang harga, paket, ongkir, voucher, dan stok saat pesanan dibuat.

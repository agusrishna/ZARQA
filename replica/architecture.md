# Kontrak pengembangan pengalaman pembeli dan Seller Center ZARQA

Dokumen ini menerjemahkan [pemetaan fitur](recon.md) menjadi urutan implementasi. Keputusan pemilik: **satu toko ZARQA**. “Replika Shopee” berarti cakupan pekerjaan dan mutu alur yang relevan, bukan marketplace multipenjual atau penggunaan aset dan layanan milik Shopee.

Tambahan referensi pemilik: [10 screenshot beranda EIGER dan 18 screenshot Shopee Seller](screenshot-map.md). Pembeli menggabungkan kurasi dan kejelasan konten EIGER dengan alur transaksi Shopee yang cocok bagi ZARQA; seller memakai padanan mandiri. Target keduanya web responsif.

## Stack dan batas kepemilikan

| Bagian | Pilihan | Alasan |
| --- | --- | --- |
| Web pembeli dan seller | Next.js, TypeScript, desain ZARQA | Kode aktif dan alur transaksi sudah ada; menjaga satu web yang bisa diuji |
| Aturan bisnis | Firebase Functions Python | Satu penulis tepercaya untuk pembayaran, stok, ongkir, retur, dan promo |
| Data dan identitas | Firestore, Auth, Storage di `zarqa-erp-system` | Infrastruktur sekarang; staging memakai database, bucket, app dan codebase khusus ZARQA |
| Integrasi | Midtrans dan Biteship melalui adaptor server | Kunci provider dan keputusan keuangan tidak berada di klien |
| Rust | Modul kritis setelah pengukuran | Diaktifkan hanya bila bukti latensi/biaya menunjukkan manfaat |

Tidak ada ketergantungan pada endpoint, akun, data, atau jaringan internal Shopee. Fitur seperti chat, kampanye dan analitik memakai layanan dan data milik ZARQA.

## Domain dan kontrak minimum

| Domain | Data/operasi utama | Aturan terpenting |
| --- | --- | --- |
| Katalog | Product, Variant, Media, SizeGuide | SKU unik; perubahan media dan status produk diaudit |
| Inventaris | StockMovement, Reservation | `0 ≤ reserved ≤ stock`; satu transisi stok per order |
| Checkout | Cart, Quote, Order, PaymentAttempt | Total dihitung server; idempotency key stabil; tarif dan harga punya masa berlaku |
| Pemenuhan | Shipment, Label, TrackingEvent | Pickup dan label ulang tidak menciptakan shipment kedua |
| Purnajual | ReturnCase, Inspection, RefundDecision | Refund dan restock adalah keputusan terpisah; ledger tidak dihapus |
| Promosi | Voucher, Campaign, Bundle, Redemption | Kuota dan margin diperiksa secara atomik; aturan tumpukan eksplisit |
| Layanan | Conversation, Message, Notification, Consent | Hanya pembeli terkait dan staf berwenang; broadcast wajib opt in |
| Analitik | Event, Aggregate, Attribution | Data pribadi minimum, agregasi dapat dibangun ulang, definisi metrik tetap |
| Keuangan | Settlement, Fee, Refund, ReconciliationCase | Order dibedakan dari kas masuk; selisih terlihat dan dapat ditindak |
| Akses | StaffRole, AuditEvent | Owner mengelola role; aksi sensitif dicatat; aplikasi lain dalam project Firebase tidak terdampak |

Nama entitas baru di atas adalah rancangan, bukan klaim bahwa koleksi sudah dibuat. Skema final dan Security Rules disetujui per irisan implementasi sebelum deploy. Data seller harus dibatasi dengan cursor, index, pagination, dan role yang diverifikasi di server/rules.

## Urutan irisan vertikal

| Gelombang | Hasil yang dapat didemonstrasikan | Gerbang kelulusan |
| --- | --- | --- |
| A. Transaksi dan operasi | Rekonsiliasi, panduan ukuran, dan pelacakan sudah tergabung; selesaikan PR tindak lanjut kiriman setelah CI dan tutup gap refund/retur | Order dari beli sampai selesai/retur pada emulator; stok, kas dan status konsisten |
| B. Seller harian | Dashboard tugas, antrean SLA, filter pesanan, stok tersedia/terpesan, aksi massal dengan hasil per order | Staf menyelesaikan 20 order fixture tanpa duplikasi pickup atau label |
| C. Katalog dan promosi | Editor produk lengkap, impor/ekspor pratinjau, voucher kuota, bundel dan kampanye | Baris gagal dapat diperbaiki; promo tidak membuat total negatif atau melampaui kuota |
| D. Layanan dan retensi | Chat pembeli–seller, notifikasi, rincian pembeli, broadcast berbasis izin | Izin dan privasi diuji; pesan duplikat dan retry aman |
| E. Keuangan dan insight | Ledger pendapatan/biaya/refund, rekonsiliasi, funnel dan laporan | Angka laporan dapat ditelusuri ke order/provider; zona waktu dan tanggal jelas |
| F. Penyempurnaan pembeli | Pencarian, rekomendasi, promo, purnajual dan aksesibilitas end to end | Tugas mobile selesai pada data realistis; pengukuran p75 dan kesalahan tercatat |

Setiap gelombang mencakup desain desktop/mobile, keadaan kosong/loading/error, role, Security Rules, tes alur nyata di emulator, indeks dan batas baca, dokumentasi, serta CI. Deploy hanya lewat workflow yang menargetkan resource ZARQA di staging. Rilis produksi memerlukan hasil staging dan rollback yang teruji.

## Ukuran kemajuan

Gunakan [features.csv](features.csv) sebagai inventaris. Nilai `partial` berarti layar atau sebagian alur ada, **bukan** siap produksi. Ubah menjadi `yes` setelah perilaku, izin, kegagalan, dan alur ponsel terbukti. Skrip `replica-diff/parity.py` menghasilkan skor inventaris, bukan audit kualitas. Tidak boleh menyebut replika “lengkap” selama ada fitur `must` yang `no` atau `partial`.

Sebelum desain rinci per gelombang, lakukan observasi manual fitur Shopee yang dapat diakses secara sah dari dokumentasi publik atau akun pemilik sendiri, lalu catat sumber, tanggal, langkah, status kosong/gagal dan ukuran layar di [recon.md](recon.md). Jangan mengasumsikan screenshot panduan lama mencerminkan versi Seller Centre saat ini.

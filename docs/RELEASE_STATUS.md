# Status rilis ZARQA

Dokumen ini mendampingi [grandplan](GRANDPLAN.md). Status di sini membedakan implementasi lokal, gate CI, staging, dan produksi. Firebase project bersama adalah `zarqa-erp-system`; aplikasi lain di project itu tidak menjadi target rilis ZARQA.

| Tahap | Implementasi lokal | Gate yang belum lulus |
|---|---|---|
| 0 Baseline | Rute awal, fixture emulator, dan skrip rilis tersedia | Ulangi gate penuh pada checkout bersih di CI |
| 1 Integritas transaksi | Reservasi banyak SKU, webhook idempoten, rekonsiliasi, dan tes emulator tersedia | Validasi provider dan pemulihan pembayaran yang belum pasti |
| 2 Fondasi Rust | Prototipe Axum dan Leptos, SSR katalog, sesi emulator, serta tes Rust tersedia | Mode live Rust belum memilih Firestore bernama dan tidak boleh diarahkan ke project bersama |
| 3 Pembelian | Keranjang, Beli Sekarang, alamat, ongkir, voucher, dan riwayat tersedia untuk uji lokal | Skenario sandbox pembayaran dan pengiriman, serta pemulihan sesi di perangkat nyata |
| 4 Operasional | Pickup, status kurir, label, retur, dan keputusan stok retur tersedia dalam implementasi lokal | Validasi provider asli, refund aktual, impor, rekonsiliasi laporan dan kebijakan operasi |
| 5 Peralihan | Workflow verifikasi, database dan bucket staging, identitas OIDC CI, serta guard target tersedia | Izin deploy CI, Functions, Auth, web, observabilitas, rollback dan CI deployment belum siap |
| 6 Optimasi | Ada pengukuran lokal katalog dan checkout untuk pembanding | Baseline trafik nyata, p75 Core Web Vitals, biaya per order, hipotesis dan eksperimen |

## Batas resource staging

- Firestore staging memakai database `zarqa-staging`. Database `(default)`, `default`, `zarqashop`, dan database aplikasi lain tetap di luar cakupan.
- Storage staging memakai bucket `zarqa-erp-system-staging`. Bucket produksi dan aplikasi lain tetap di luar cakupan.
- RTDB belum dipakai oleh kode ZARQA ini, sehingga belum dibuat instance staging.
- Firebase Auth dan IAM masih berlaku pada tingkat project. Akun uji staging harus dibatasi; isolasi pengguna penuh memerlukan tenant Identity Platform atau project terpisah.
- Workflow `deploy-staging.yml` hanya menerbitkan rules dan indexes ke resource staging. Ia tidak menerbitkan Functions, RTDB, Auth, atau App Hosting.
- Database dan bucket staging baru dibuat pada 19 Desember 2026 dan diverifikasi lagi setelah pembuatan. Jangan ganti nama, aturan, atau isi resource aplikasi lain. CI memeriksa database dan bucket sudah ada di `asia-southeast2` sebelum deploy sehingga Firebase CLI tidak membuat database di lokasi default secara otomatis.

## Gate sebelum deploy transaksi dan web

1. Pastikan tes CI pada commit yang sama lulus dan `firebase.staging.json` lolos `scripts/staging-preflight.cjs --ci`.
2. Database dan bucket staging sudah dibuat. Verifikasi lagi ID, lokasi, rules, dan izin deploy khusus resource tersebut sebelum menjalankan workflow.
3. Pisahkan nama serta codebase Functions staging, set klien Python dan trigger Firestore ke `zarqa-staging`, dan uji tidak ada penulisan ke database default.
4. Sediakan kunci provider testing, webhook terpisah, akun uji, batas biaya dan observabilitas. Tetap gunakan simulasi lokal untuk cek ongkir sampai validasi berbayar disetujui.
5. Hubungkan backend App Hosting khusus staging dengan rollout otomatis nonaktif. Konfigurasi publik harus menunjuk ke database dan bucket staging sebelum build.
6. Uji checkout, webhook, pengiriman, retur, hak akses dan rollback dari CI. Hanya setelah itu lakukan rollout web uji.

## Bukti terakhir

Pada pemeriksaan lokal terakhir, lint, TypeScript, build Next.js, 7 tes guard staging, dan 14 tes Rust lulus. Gate rilis penuh berhenti pada Java lokal yang crash saat Firebase Emulator memeriksa `java -version`; ini belum membuktikan suite Chrome dan Python emulator lulus untuk commit ini. GitHub CI pada checkout bersih masih harus menjalankan gate tersebut. Status commit, push, dan deployment harus dibaca dari GitHub Actions dan riwayat rilis, bukan diasumsikan dari dokumen ini.

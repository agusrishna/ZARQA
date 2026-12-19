# Status rilis ZARQA

Dokumen ini mendampingi [grandplan](GRANDPLAN.md). Status di sini membedakan implementasi lokal, gate CI, staging, dan produksi. Firebase project bersama adalah `zarqa-erp-system`; aplikasi lain di project itu tidak menjadi target rilis ZARQA.

| Tahap | Implementasi lokal | Gate yang belum lulus |
|---|---|---|
| 0 Baseline | Rute awal, fixture emulator, dan skrip rilis tersedia | Ulangi gate penuh pada checkout bersih di CI |
| 1 Integritas transaksi | Reservasi banyak SKU, webhook idempoten, rekonsiliasi, dan tes emulator tersedia | Validasi provider asli, termasuk cek status sebelum pelepasan stok dan expiry Snap. Keputusan atas pesanan yang ditahan masih manual |
| 2 Fondasi Rust | Prototipe Axum dan Leptos, SSR katalog, sesi emulator, serta tes Rust tersedia | Mode live Rust belum memilih Firestore bernama dan tidak boleh diarahkan ke project bersama |
| 3 Pembelian | Keranjang, Beli Sekarang, alamat, ongkir, voucher, dan riwayat tersedia untuk uji lokal | Skenario sandbox pembayaran dan pengiriman, serta pemulihan sesi di perangkat nyata |
| 4 Operasional | Pickup, status kurir, label, retur, dan keputusan stok retur tersedia dalam implementasi lokal | Validasi provider asli, refund aktual, impor, rekonsiliasi laporan dan kebijakan operasi |
| 5 Peralihan | Workflow verifikasi lulus, 10 indeks Firestore siap, Rules Firestore dan Storage staging terbit, serta konfigurasi isolasi Functions (`zarqa-staging`) dan build Next.js staging sudah disiapkan secara lokal | Workflow CI Functions staging siap tetapi belum dijalankan: menunggu service account runtime `zarqa-staging-functions` dan izin IAM deploy. Secret provider, Auth, web App Hosting, observabilitas dan rollback belum siap |
| 6 Optimasi | Ada pengukuran lokal katalog dan checkout untuk pembanding | Baseline trafik nyata, p75 Core Web Vitals, biaya per order, hipotesis dan eksperimen |

## Batas resource staging

- Firestore staging memakai database `zarqa-staging`. Database `(default)`, `default`, `zarqashop`, dan database aplikasi lain tetap di luar cakupan.
- Storage staging memakai bucket `zarqa-erp-system-staging`. Bucket produksi dan aplikasi lain tetap di luar cakupan.
- RTDB belum dipakai oleh kode ZARQA ini, sehingga belum dibuat instance staging.
- Firebase Auth dan IAM masih berlaku pada tingkat project. Akun uji staging harus dibatasi; isolasi pengguna penuh memerlukan tenant Identity Platform atau project terpisah.
- Workflow `deploy-staging.yml` hanya menerbitkan indeks. Workflow manual `deploy-staging-rules.yml` menargetkan rules database Firestore dan bucket Storage staging melalui konfigurasi khusus. Keduanya tidak menerbitkan Functions, RTDB, Auth, atau App Hosting.
- Service account staging memiliki `roles/datastore.indexAdmin` dengan kondisi IAM yang menunjuk hanya ke `projects/zarqa-erp-system/databases/zarqa-staging`, serta `roles/serviceusage.serviceUsageViewer` untuk pemeriksaan baca API oleh Firebase CLI.
- Setelah persetujuan eksplisit pemilik project, service account staging diberi role kustom `zarqaStagingRulesDeployer` untuk `rulesets.create/get/test`, `releases.create/get/list/update`, dan `resourcemanager.projects.get` yang dibutuhkan Firebase CLI. Izin itu berlaku di seluruh project karena IAM Conditions tidak menyediakan pembatasan `resource.name` untuk Firebase Rules releases. Workflow Rules dan guard target membatasi operasi CI ke `zarqa-staging` dan `zarqa-erp-system-staging`. Role tidak memberi izin menghapus ruleset atau release.
- Database dan bucket staging baru dibuat pada 19 Desember 2026 dan diverifikasi lagi setelah pembuatan. Jangan ganti nama, aturan, atau isi resource aplikasi lain. CI memeriksa database Firestore sudah ada di `asia-southeast2` sebelum deploy sehingga Firebase CLI tidak membuat database di lokasi default secara otomatis.

## Gate sebelum deploy transaksi dan web

1. Pastikan tes CI pada commit yang sama lulus dan konfigurasi indeks serta rules staging lolos `scripts/staging-preflight.cjs --ci`.
2. Database dan bucket staging sudah dibuat. Verifikasi lagi ID, lokasi, rules, dan izin deploy khusus resource tersebut sebelum menjalankan workflow.
3. Isolasi Functions staging tersedia: `firebase.staging-functions.json`, trigger `database=database_id`, `set_user_role` disembunyikan, dan service account runtime khusus `zarqa-staging-functions` saat `is_staging=True`. Workflow manual `deploy-staging-functions.yml` menulis `functions/.env.staging` hanya di runner, deploy dengan alias `staging`, lalu memverifikasi env, service account, label codebase, dan database trigger setiap fungsi yang terdeploy. Sebelum menjalankannya, pemilik project perlu membuat service account runtime dan menyetujui IAM di [runbook](STAGING_RUNBOOK.md#gate-sebelum-staging-transaksi), lalu uji tidak ada penulisan ke database default.
4. Sediakan kunci provider testing, webhook terpisah, akun uji, batas biaya dan observabilitas. Tetap gunakan simulasi lokal untuk cek ongkir sampai validasi berbayar disetujui.
5. Hubungkan backend App Hosting khusus staging dengan rollout otomatis nonaktif. Konfigurasi publik harus menunjuk ke database dan bucket staging sebelum build.
6. Uji checkout, webhook, pengiriman, retur, hak akses dan rollback dari CI. Hanya setelah itu lakukan rollout web uji.

## Bukti terakhir

Pada pemeriksaan lokal terakhir, lint, TypeScript, build Next.js, 10 tes guard staging, 14 tes Rust, dan 4 tes target Firestore Python lulus. Gate rilis penuh lokal berhenti pada Java yang crash saat Firebase Emulator memeriksa `java -version`. [PR #1](https://github.com/agusrishna/ZARQA/pull/1) merge ke `main` setelah [CI pada `38be880`](https://github.com/agusrishna/ZARQA/actions/runs/50503283315) lulus. [Workflow staging](https://github.com/agusrishna/ZARQA/actions/runs/50505786382) pada merge commit `5f94bd4` lulus di attempt kedua pada 19 Desember 2026. Attempt pertama gagal sebelum perubahan indeks karena service account belum memiliki `serviceusage.services.get`; izin baca itu ditambahkan, lalu hanya job deploy diulang. Log Firebase CLI menyatakan indeks diterbitkan ke database `zarqa-staging`. Pemeriksaan cloud terakhir menemukan seluruh 10 indeks berstatus `READY` pada 19 Desember 2026.

[PR #3](https://github.com/agusrishna/ZARQA/pull/3) merge setelah gate emulator lulus. [Workflow Rules staging](https://github.com/agusrishna/ZARQA/actions/runs/50518595349) pada merge commit `d1b6edf` lulus di attempt kedua pada 19 Desember 2026. Attempt pertama berhasil mengompilasi kedua rules tetapi berhenti sebelum release karena Firebase CLI memerlukan `resourcemanager.projects.get`; izin baca itu ditambahkan ke role kustom. Attempt kedua merilis `firestore.rules` ke `cloud.firestore/zarqa-staging` dan `storage.rules` ke `firebase.storage/zarqa-erp-system-staging`. Postcheck CI membaca kedua release target dan berhasil. Tidak ada Functions, Auth, RTDB, atau web yang dideploy oleh workflow ini.

Pada branch `zarqa-staging-next-and-functions`, guard build `next.config.ts` sudah disesuaikan dengan arsitektur satu project (`zarqa-erp-system` + `zarqa-staging` + `zarqa-erp-system-staging` + `NEXT_PUBLIC_FUNCTIONS_PREFIX=zarqa-staging`), konfigurasi `firebase.staging-functions.json` (codebase dan prefix `zarqa-staging`, tanpa `.env.local`) serta helper `lib/functions/name.ts` ditambahkan, trigger Firestore di `functions/main.py` diarahkan ke `database=database_id`, dan `set_user_role` tidak diekspos saat `is_staging=True`. Pemeriksaan lokal yang lulus: 11 tes preflight/web staging, `scripts/staging-preflight.cjs`, TypeScript (`tsc --noEmit`), ESLint, probe guard `next.config.ts` (menerima env staging dan menolak `(default)`), serta 5 tes target Firestore Python. Belum ada deploy Functions atau App Hosting staging yang dijalankan.

Pada branch `zarqa-staging-functions-ci`, workflow manual Functions staging ditambahkan. Fungsi staging kini berjalan sebagai `zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com`, bukan service account compute default. Discovery Python diuji dengan env staging (19 fungsi, kedua trigger Firestore ke `zarqa-staging`, tanpa `set_user_role`) dan env default (trigger ke `(default)`). Pemeriksaan lokal yang lulus: 7 tes target Firestore Python serta 12 tes preflight, termasuk guard berkas env Functions dan postcheck hasil deploy. Workflow ini belum dijalankan; service account runtime dan izin deploy Functions belum dibuat.

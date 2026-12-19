# Runbook staging satu project Firebase

Status rilis dan pekerjaan terbuka ada di [RELEASE_STATUS.md](RELEASE_STATUS.md). Dokumen ini mencatat prosedur deploy resource ZARQA tanpa mengubah aplikasi lain dalam `zarqa-erp-system`.

## Identitas target

| Resource | Target staging | Batas |
|---|---|---|
| Firebase project | `zarqa-erp-system` | Project ini juga menampung aplikasi lain |
| Firebase Web App | `ZARQA` | App ID `1:1035955203879:web:0c17431ddbbb66e6320302`; pendaftaran sudah ada |
| Firestore | `zarqa-staging` di `asia-southeast2` | Sudah dibuat dengan delete protection; `(default)` dan database lain tidak boleh diubah |
| Storage | `zarqa-erp-system-staging` di `ASIA-SOUTHEAST2` | Sudah dibuat dan ditautkan ke Firebase; bucket lain tidak boleh diubah |
| RTDB | Belum dipakai | Tidak ada target deploy RTDB |
| Auth | Project bersama | Akun uji dibatasi; fungsi pengelolaan role tidak dideploy ke staging saat ini |
| App Hosting | Backend ZARQA khusus belum dibuat | Backend `wealth-os` yang sudah ada tidak boleh diubah |

Daftar resource dibaca pada 19 Desember 2026. Periksa ulang sebelum provisioning karena resource cloud bisa berubah.

## Jalur rilis yang tersedia

1. Pull request menjalankan `.github/workflows/verify.yml` dengan Firebase Emulator `demo-zarqa`. Lulusnya build dan tes ini adalah syarat sebelum merge.
2. Workflow manual `.github/workflows/deploy-staging.yml` hanya berjalan dari branch default dan environment GitHub `staging`.
3. `scripts/staging-preflight.cjs --ci` memeriksa project, ID database, region, target bucket, dan ketiadaan konfigurasi Functions, RTDB, serta Hosting.
4. Setelah autentikasi OIDC, CI memeriksa database staging sudah ada di region yang ditentukan. Langkah deploy menerbitkan hanya indeks Firestore melalui `firebase.staging-indexes.json` dengan `--only firestore:indexes`.
5. Bila target belum ada atau variabel CI belum diset, workflow berhenti sebelum deploy. Firebase CLI dapat membuat Firestore database otomatis saat deploy, sehingga pemeriksaan keberadaan sebelum deploy tidak boleh dilewati.

Environment `staging` sudah memiliki `FIREBASE_STAGING_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT`. Pool OIDC `zarqa-staging-ci` menerima token hanya dari repository ID `1287629069`, branch `main`, dan environment `staging`. Service account `zarqa-staging-deploy` diberi `roles/datastore.indexAdmin` dengan kondisi `resource.name=="projects/zarqa-erp-system/databases/zarqa-staging"` dan `roles/serviceusage.serviceUsageViewer` untuk pemeriksaan baca API oleh Firebase CLI. Workflow pertama gagal pada izin baca tersebut; attempt kedua berhasil menerbitkan 10 indeks ke database staging. Periksa status indeks dengan `gcloud firestore indexes composite list --database=zarqa-staging --project=zarqa-erp-system`; seluruh 10 indeks sudah `READY` pada pemeriksaan 19 Desember 2026. Periksa kembali sebelum rilis web. Auto-review menolak role Firebase Rules yang berlaku di seluruh project bersama. Deploy rules Firestore dan Storage tetap tertahan; jangan memakai service account aplikasi lain atau memberikan izin itu melalui jalur lain tanpa menyelesaikan keputusan akses project.

## Gate sebelum staging transaksi

Functions Python saat ini memakai nama yang sama dengan fungsi produksi dan klien Firestore default. Deploy kode tersebut ke project bersama dapat memperbarui fungsi yang dipakai aplikasi lain. Siapkan paket/codebase dan nama fungsi staging khusus, database bernama di semua klien server, trigger yang menunjuk database bernama, serta rahasia provider testing. Uji bahwa checkout, webhook, scheduler, dan role tidak menyentuh database default atau pengguna aplikasi lain. Setelah itu baru tambahkan langkah deploy Functions dan App Hosting ke CI.

RTDB tetap tidak disentuh. Jika fitur baru benar-benar memakainya, buat instance khusus dan rules khusus setelah desain data serta biaya disetujui.

## Pemulihan

Jika deploy indeks gagal, baca log job dan periksa status indeks di database `zarqa-staging`. Jangan jalankan `firebase deploy` tanpa `--config firebase.staging-indexes.json --only firestore:indexes`. Ulangi dari commit yang lulus CI. Jangan mengubah indeks, ruleset, atau bucket aplikasi lain.

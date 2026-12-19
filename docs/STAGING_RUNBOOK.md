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
2. Workflow manual `.github/workflows/deploy-staging.yml` untuk indeks dan `.github/workflows/deploy-staging-rules.yml` untuk Rules hanya berjalan dari branch default dan environment GitHub `staging`.
3. `scripts/staging-preflight.cjs --ci` memeriksa project, ID database, region, target bucket, dan ketiadaan konfigurasi Functions, RTDB, serta Hosting.
4. Setelah autentikasi OIDC, CI memeriksa database staging sudah ada di region yang ditentukan. Workflow indeks memakai `firebase.staging-indexes.json --only firestore:indexes`. Workflow Rules memakai `firebase.staging-rules.json --only firestore:rules,storage:staging` dan memastikan kedua release staging ada setelah deploy.
5. Bila target belum ada atau variabel CI belum diset, workflow berhenti sebelum deploy. Firebase CLI dapat membuat Firestore database otomatis saat deploy, sehingga pemeriksaan keberadaan sebelum deploy tidak boleh dilewati.

Environment `staging` sudah memiliki `FIREBASE_STAGING_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT`. Pool OIDC `zarqa-staging-ci` menerima token hanya dari repository ID `1287629069`, branch `main`, dan environment `staging`. Service account `zarqa-staging-deploy` diberi `roles/datastore.indexAdmin` dengan kondisi `resource.name=="projects/zarqa-erp-system/databases/zarqa-staging"` dan `roles/serviceusage.serviceUsageViewer` untuk pemeriksaan baca API oleh Firebase CLI. Workflow indeks berhasil menerbitkan 10 indeks ke database staging; semuanya `READY` pada pemeriksaan 19 Desember 2026. Periksa ulang dengan `gcloud firestore indexes composite list --database=zarqa-staging --project=zarqa-erp-system` sebelum rilis web.

Pemilik project menyetujui izin Firebase Rules tingkat project setelah auto-review sebelumnya menolak akses tanpa persetujuan khusus. Role kustom `projects/zarqa-erp-system/roles/zarqaStagingRulesDeployer` kini terikat ke service account CI. Role itu hanya memuat izin baca, uji, pembuatan ruleset, create/update release, serta `resourcemanager.projects.get` untuk Firebase CLI; tidak memiliki izin delete. IAM Conditions belum mendukung pembatasan `resource.name` pada Firebase Rules, sehingga perubahan release tetap harus dibatasi oleh workflow, config, guard, dan review PR. Jangan pakai perintah deploy Rules di luar workflow tersebut.

Workflow Rules pada 19 Desember 2026 berhasil di attempt kedua. Attempt pertama berhenti sebelum release karena izin baca project belum ada; attempt kedua merilis `cloud.firestore/zarqa-staging` dan `firebase.storage/zarqa-erp-system-staging`. Postcheck CI membaca kedua release tersebut. Periksa [run CI](https://github.com/agusrishna/ZARQA/actions/runs/50518595349) sebelum mengulang atau rollback.

## Gate sebelum staging transaksi

Isolasi kode Functions staging sudah disiapkan di `firebase.staging-functions.json` (`codebase: "zarqa-staging"`, `prefix: "zarqa-staging"`, mengabaikan `.env.local`), `functions/main.py` (trigger Firestore memakai `database=database_id` dan `set_user_role` tidak diekspos saat `is_staging=True`), serta frontend `lib/functions/name.ts` dan `apphosting.staging.yaml` (`NEXT_PUBLIC_FUNCTIONS_PREFIX=zarqa-staging`). Guard `next.config.ts` juga sudah disesuaikan untuk model satu project (`zarqa-erp-system`).

Workflow manual `.github/workflows/deploy-staging-functions.yml` sudah disiapkan tetapi **belum dijalankan**. Urutannya:

1. `scripts/staging-preflight.cjs --ci` memeriksa target, lalu `functions/tests/test_firestore_target.py` menjalankan discovery `main.py` dengan env staging. Tes gagal bila ada trigger Firestore di luar `zarqa-staging`, fungsi yang tidak berjalan sebagai service account runtime staging, atau `set_user_role` ikut terdaftar.
2. Setelah OIDC, CI memastikan database `zarqa-staging` ada di `asia-southeast2` dan service account runtime `zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com` sudah dibuat.
3. `--write-functions-env` menulis `functions/.env.staging` di runner saja, berisi tepat `ZARQA_APP_ENVIRONMENT=staging`, `ZARQA_FIRESTORE_DATABASE=zarqa-staging`, `MIDTRANS_IS_PRODUCTION=false`, dan `BITESHIP_AUTO_RECONCILE=false`. Guard menolak bila `functions/.env`, `.env.zarqa-erp-system`, `.env.default`, atau `.env.staging` sudah ada, karena dua berkas pertama juga terbaca oleh deploy produksi project ini.
4. Deploy memakai `--project staging` (alias, agar Firebase CLI memuat `.env.staging`) dan `--only functions:zarqa-staging`. Jangan menambah `--force`: Firebase CLI hanya menghapus fungsi di codebase `zarqa-staging`, dan tanpa `--force` mode non-interaktif berhenti alih-alih menghapus.
5. Postcheck `--functions-postcheck` membaca `gcloud functions list` dan gagal bila fungsi berawalan `zarqa-staging-` tidak berlabel codebase staging, tidak berjalan sebagai service account runtime staging, tidak membawa keempat env di atas, memiliki trigger Firestore ke database lain, atau memuat `set_user_role`. Fungsi aplikasi lain diabaikan dan tidak diubah.

Selama staging, `functions/main.py` memasang `service_account` khusus lewat `set_global_options`. Fungsi staging tidak berjalan sebagai service account compute default, yang biasanya memiliki Editor di seluruh project. Fungsi staging hanya membutuhkan Firestore; Storage dan Auth Admin tidak dipakai karena `set_user_role` tidak dideploy.

Sebelum menjalankan workflow Functions staging pertama kali, pemilik project perlu menyetujui dan menyiapkan IAM berikut. Daftar ini adalah kandidat minimal; cocokkan dengan dokumentasi Cloud Functions gen2 dan pesan error Firebase CLI sebelum memberikan izin yang lebih luas.

| Identitas | Kandidat izin | Cakupan |
|---|---|---|
| Runtime `zarqa-staging-functions` (baru) | `roles/datastore.user` | Kondisi IAM `resource.name == "projects/zarqa-erp-system/databases/zarqa-staging"` atau berawalan `projects/zarqa-erp-system/databases/zarqa-staging/` |
| Runtime `zarqa-staging-functions` | `roles/logging.logWriter`, `roles/eventarc.eventReceiver` | Project; dibutuhkan untuk log dan trigger Firestore |
| Runtime `zarqa-staging-functions` | `roles/run.invoker` | Layanan Cloud Run fungsi staging, untuk Cloud Scheduler dan Eventarc |
| CI `zarqa-staging-deploy` | `roles/iam.serviceAccountUser` | **Hanya** pada resource service account `zarqa-staging-functions`, bukan project |
| CI `zarqa-staging-deploy` | `roles/cloudfunctions.developer` atau `roles/cloudfunctions.admin` | Project; admin diperlukan bila CLI harus memberi akses publik ke callable dan webhook |
| CI `zarqa-staging-deploy` | `roles/cloudscheduler.admin` | Project; untuk dua fungsi terjadwal |

Izin deploy Functions di atas berlaku di seluruh project, karena Cloud Functions tidak mendukung kondisi IAM per nama fungsi. Isolasi tetap bergantung pada config, guard, postcheck, dan review PR, sama seperti role Rules. Jangan beri `iam.serviceAccountUser` pada service account compute default.

Setelah IAM siap:
1. Jalankan workflow dari `main`, lalu panggil `zarqa-staging-healthcheck` dan periksa log tidak ada akses ke database `(default)`.
2. Siapkan rahasia sandbox (`MIDTRANS_SERVER_KEY`, `BITESHIP_API_KEY`, `BITESHIP_WEBHOOK_SECRET`) dan binding `secrets=[...]` / `SecretParam` di `functions/main.py` serta variabel origin gudang (`BITESHIP_ORIGIN_*`) sebelum menguji checkout/kurir nyata — selama belum diset, endpoint pembayaran dan pengiriman gagal tertutup (`FAILED_PRECONDITION` / `503`).
3. Fungsi berjalan di `us-central1` sementara database staging ada di `asia-southeast2`. Trigger Firestore tetap berada di region database, tetapi setiap baca/tulis menyeberang region. Ukur latensinya sebelum memutuskan memindahkan region fungsi staging (perubahan region juga menyentuh `lib/firebase/client.ts`).
4. Uji bahwa checkout, webhook, dan scheduler tidak menyentuh database default atau pengguna aplikasi lain. Setelah itu baru jalankan rollout App Hosting staging.

RTDB tetap tidak disentuh. Jika fitur baru benar-benar memakainya, buat instance khusus dan rules khusus setelah desain data serta biaya disetujui.

## Pemulihan

Jika deploy indeks atau Rules gagal, baca log job dan identifikasi langkah yang selesai. Periksa indeks di database `zarqa-staging` dan release Rules untuk `cloud.firestore/zarqa-staging` serta `firebase.storage/zarqa-erp-system-staging`. Ulangi hanya job gagal dari commit yang lulus CI setelah penyebabnya diperbaiki. Untuk rollback Rules, terbitkan lagi berkas rules dari commit staging terakhir yang sehat melalui workflow Rules. Jangan mengubah indeks, ruleset, atau bucket aplikasi lain.

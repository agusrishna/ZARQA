# Runbook staging satu project Firebase

Status rilis dan pekerjaan terbuka ada di [RELEASE_STATUS.md](RELEASE_STATUS.md). Dokumen ini mencatat prosedur deploy resource ZARQA tanpa mengubah aplikasi lain dalam `zarqa-erp-system`.

## Identitas target

| Resource | Target staging | Batas |
|---|---|---|
| Firebase project | `zarqa-erp-system` | Project ini juga menampung aplikasi lain |
| Firebase Web App | `ZARQA Staging` | App ID `1:1035955203879:web:897ea9bcb23dea76320302`, dibuat 21 Desember 2026. Web App `ZARQA` lama (`…0c17431ddbbb66e6320302`) sudah tidak ada di project; `.env.local` lama masih menyebut ID itu |
| Firestore | `zarqa-staging` di `asia-southeast2` | Sudah dibuat dengan delete protection; `(default)` dan database lain tidak boleh diubah |
| Storage | `zarqa-erp-system-staging` di `ASIA-SOUTHEAST2` | Sudah dibuat dan ditautkan ke Firebase; bucket lain tidak boleh diubah |
| RTDB | Belum dipakai | Tidak ada target deploy RTDB |
| Auth | Project bersama | Akun uji dibatasi; fungsi pengelolaan role tidak dideploy ke staging saat ini |
| App Hosting | Backend `zarqa-staging` di `asia-southeast1`, environment `staging`, URL https://zarqa-staging--zarqa-erp-system.asia-southeast1.hosted.app | Rollout otomatis nonaktif; tidak ada backend lain di project saat dibuat. Site Hosting klasik `store-zarqa` dan `seller-zarqa` hanya mengalihkan (302, path ikut) ke URL ini dan ke `/seller`, supaya tautannya mudah: https://store-zarqa.web.app dan https://seller-zarqa.web.app |

Daftar resource dibaca pada 19 Desember 2026 dan diperbarui 21 Desember 2026.

### App Hosting staging

Tautan mudah (21 Desember 2026): site Hosting `store-zarqa` dirilis tanpa file, hanya redirect 302 `^/(?P<path>.*)$` ke URL `hosted.app` staging, sehingga `store-zarqa.web.app` dan `store-zarqa.firebaseapp.com` membuka staging. Site `seller-zarqa` (dibuat pemilik) dirilis dengan cara yang sama ke `/seller/<path>`, sehingga `seller-zarqa.web.app` membuka Seller Center; tanpa sesi, proxy mengarahkan ke `/login`. `zarqa.co.id` belum terdaftar di PANDI (RDAP 404), jadi tidak dipasang di mana pun: dilepas dari site Hosting, App Hosting, authorized domain Auth, dan key App Check, karena domain yang belum dimiliki tidak boleh diizinkan di Auth. Setelah domain dibeli, pasang ke backend (production bila sudah ada), tambahkan ke Auth dan key App Check, lalu isi record DNS yang diminta Console. `seller.<domain>/` diarahkan ke `/seller` oleh `lib/sellerHost.ts`; sesi login berlaku per host.

Backend `zarqa-staging` memakai koneksi GitHub `apphosting-github-conn-c445pxo` (repo `agusrishna/ZARQA`, root `/`), Web App `ZARQA Staging`, dan service account `firebase-app-hosting-compute` yang sudah ada sejak sebelumnya. Tidak ada grant IAM baru; akun itu memegang `firebaseapphosting.computeRunner`, `firebase.sdkAdminServiceAgent`, `developerconnect.readTokenAccessor`, `storage.objectViewer`, dan `aiplatform.user` di tingkat project. Environment `staging` memuat `apphosting.staging.yaml`, dan guard `next.config.ts` menolak build bila project, database, bucket, prefix Functions, atau Web App tidak cocok.

Rollout tidak otomatis. Rilis baru: buat build dari commit `main` yang CI-nya hijau, lalu rollout build itu (Console App Hosting atau `firebase apphosting:rollouts:create zarqa-staging --git_commit <sha>`). Rollout pertama pada 21 Desember 2026 memakai `b5d96c1`: build `READY`, rollout `SUCCEEDED`, `/`, `/login`, `/cart`, `/search` membalas 200, `/seller` mengarah ke `/login`, dan bundel klien memuat App ID staging, database `zarqa-staging`, bucket staging, serta prefix `zarqa-staging`. Login dan checkout belum diuji di peramban. Domain `hosted.app` belum masuk daftar authorized domain Auth; login email/sandi tidak memerlukannya, tetapi tautan email dan login OAuth akan memerlukannya. Rollback: rollout ulang build sehat sebelumnya dari riwayat rollout. Periksa ulang sebelum provisioning karena resource cloud bisa berubah.

Workflow manual `deploy-staging-web.yml` menjalankan jalur itu dari `main`: mensyaratkan `Verify ZARQA` lulus pada SHA yang sama, memeriksa backend lewat `scripts/staging-web.cjs backend` (environment `staging`, Web App tertaut, root repo ZARQA, URL cocok), menunggu semua indeks komposit staging `READY`, membuat build dan rollout untuk SHA itu lewat App Hosting REST API, menunggu rollout `SUCCEEDED`, lalu menguji `/`, `/login`, `/cart` (200), `/seller` (307) dan memastikan bundel klien menunjuk database dan bucket staging. ID build dan rollout berasal dari SHA supaya percobaan ulang tidak membuat versi ganda.

Build App Hosting dari `codebase` membuat akun runtime backend mengambil token GitHub lewat Developer Connect. Developer Connect tidak mendukung pembatasan per repo (kondisi IAM diabaikan dan tidak ada IAM per koneksi), sedangkan project bersama punya tujuh koneksi GitHub, termasuk `agusrishna/ZARQA-List-Order`. Karena itu workflow mengunggah `git archive` commit yang sudah diverifikasi ke bucket privat `zarqa-erp-system-staging-web-source` (`ci/<sha>.tar.gz`, dihapus otomatis setelah 14 hari, tidak bisa ditimpa CI) lalu membuat build dari arsip itu. Tidak ada akun ZARQA yang memegang token GitHub. Sejak 21 Desember 2026 backend `zarqa-staging` berjalan sebagai `zarqa-staging-web`, bukan `firebase-app-hosting-compute` bersama.

| Akun | Role | Cakupan |
|---|---|---|
| CI `zarqa-staging-deploy` | Role kustom `zarqaStagingAppHostingRollout`: `firebaseapphosting.backends.list/get`, `builds.create/get`, `rollouts.create/get/list`, `operations.get` | Project, grant sementara saat rilis; guard workflow mengikat target ke backend dan repo ZARQA |
| CI `zarqa-staging-deploy` | `roles/storage.objectCreator` | Hanya bucket `zarqa-erp-system-staging-web-source` |
| CI `zarqa-staging-deploy` | `roles/iam.serviceAccountUser` | Hanya akun `zarqa-staging-web` (App Hosting membuat build sebagai akun runtime) |
| Runtime `zarqa-staging-web` | Role kustom `zarqaStagingWebRuntime`: izin `firebaseapphosting.computeRunner` tanpa Developer Connect, Storage, dan tulis Artifact Registry, ditambah `firebaseauth.users.createSession/get` untuk session cookie | Project |
| Runtime `zarqa-staging-web` | `roles/datastore.viewer` | Bersyarat database `zarqa-staging` |
| Runtime `zarqa-staging-web` | `roles/artifactregistry.writer` | Hanya repo `firebaseapphosting-images` (asia-southeast1) |
| Runtime `zarqa-staging-web` | `roles/storage.objectAdmin` / `objectViewer` | Bucket build `firebaseapphosting-sources-…-us-central1` dan `zarqa-erp-system_cloudbuild` / bucket source staging |
| CI `zarqa-staging-deploy` | `datastore.indexes.list` | Sudah tercakup `roles/datastore.indexAdmin` bersyarat database `zarqa-staging` |

Domain `zarqa-staging--zarqa-erp-system.asia-southeast1.hosted.app` sudah masuk authorized domain Auth pada 21 Desember 2026.

**Pemblokir: App Check.** Project mewajibkan App Check (`ENFORCED`) untuk Auth, Firestore, Storage, RTDB, Data Connect, dan ML, untuk semua aplikasi di project. Klien ZARQA belum memasang App Check, sehingga daftar akun di staging ditolak dengan `auth/firebase-app-check-token-is-invalid` (diuji 21 Desember 2026), dan baca/tulis Firestore atau Storage dari peramban juga akan ditolak. Halaman yang dirender server lewat Admin SDK tetap tampil. Jangan mematikan enforcement karena aplikasi lain bergantung padanya. Pada 21 Desember 2026 dibuat key reCAPTCHA Enterprise `ZARQA Staging App Check` (skor, hanya domain `hosted.app` staging) dan didaftarkan di App Check untuk Web App `ZARQA Staging`. Klien memulai App Check sebelum request pertama (`lib/firebase/client.ts`), melewatinya di emulator dan di server, dan build staging menolak jalan tanpa `NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY` dari `apphosting.staging.yaml`. Produksi nanti butuh key dan Web App sendiri.

## Jalur rilis yang tersedia

1. Pull request dan push ke `main` menjalankan gate cepat `.github/workflows/verify.yml` pada runner Linux: lint, TypeScript, tes guard staging, seluruh suite Python Functions pada emulator, build Next.js, dan Firestore Rules Emulator `demo-zarqa`. Deploy Functions staging mengulangi gate cepat ini pada SHA yang dideploy, lalu menjalankan preflight, tes discovery, dan postcheck target cloud. Gate rilis penuh pada runner Windows tetap tersedia melalui `workflow_dispatch` dengan `full_release=true`; jalankan sebelum rilis produksi atau perubahan Rust/WASM yang perlu validasi browser lintas aplikasi. Pemisahan ini menghemat menit Actions untuk deploy Functions staging.
2. Workflow manual `.github/workflows/deploy-staging.yml` untuk indeks dan `.github/workflows/deploy-staging-rules.yml` untuk Rules hanya berjalan dari branch default dan environment GitHub `staging`.
3. `scripts/staging-preflight.cjs --ci` memeriksa project, ID database, region, target bucket, dan ketiadaan konfigurasi Functions, RTDB, serta Hosting.
4. Setelah autentikasi OIDC, CI memeriksa database staging sudah ada di region yang ditentukan. Workflow indeks memakai `firebase.staging-indexes.json --only firestore:indexes`. Workflow Rules memakai `firebase.staging-rules.json --only firestore:rules,storage:staging` dan memastikan kedua release staging ada setelah deploy.
5. Bila target belum ada atau variabel CI belum diset, workflow berhenti sebelum deploy. Firebase CLI dapat membuat Firestore database otomatis saat deploy, sehingga pemeriksaan keberadaan sebelum deploy tidak boleh dilewati.

Environment `staging` sudah memiliki `FIREBASE_STAGING_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT`. Pool OIDC `zarqa-staging-ci` menerima token hanya dari repository ID `1287629069`, branch `main`, dan environment `staging`. Service account `zarqa-staging-deploy` diberi `roles/datastore.indexAdmin` dengan kondisi `resource.name=="projects/zarqa-erp-system/databases/zarqa-staging"` dan `roles/serviceusage.serviceUsageViewer` untuk pemeriksaan baca API oleh Firebase CLI. Workflow indeks berhasil menerbitkan 10 indeks ke database staging; semuanya `READY` pada pemeriksaan 19 Desember 2026. Periksa ulang dengan `gcloud firestore indexes composite list --database=zarqa-staging --project=zarqa-erp-system` sebelum rilis web.

Pemilik project menyetujui izin Firebase Rules tingkat project setelah auto-review sebelumnya menolak akses tanpa persetujuan khusus. Role kustom `projects/zarqa-erp-system/roles/zarqaStagingRulesDeployer` kini terikat ke service account CI. Role itu hanya memuat izin baca, uji, pembuatan ruleset, create/update release, serta `resourcemanager.projects.get` untuk Firebase CLI; tidak memiliki izin delete. IAM Conditions belum mendukung pembatasan `resource.name` pada Firebase Rules, sehingga perubahan release tetap harus dibatasi oleh workflow, config, guard, dan review PR. Jangan pakai perintah deploy Rules di luar workflow tersebut.

Workflow Rules pada 19 Desember 2026 berhasil di attempt kedua. Attempt pertama berhenti sebelum release karena izin baca project belum ada; attempt kedua merilis `cloud.firestore/zarqa-staging` dan `firebase.storage/zarqa-erp-system-staging`. Postcheck CI membaca kedua release tersebut. Periksa [run CI](https://github.com/agusrishna/ZARQA/actions/runs/50518595349) sebelum mengulang atau rollback.

Rules terbaru dari PR #72 diterbitkan ulang pada 20 Desember 2026 lewat [workflow staging](https://github.com/agusrishna/ZARQA/actions/runs/50647681484) setelah CI `main` untuk SHA yang sama lulus. Postcheck release Firestore dan Storage staging lulus; workflow tidak menarget aplikasi lain.

## Gate sebelum staging transaksi

Isolasi kode Functions staging sudah disiapkan di `firebase.staging-functions.json` (`codebase: "zarqa-staging"`, `prefix: "zarqa-staging"`, mengabaikan `.env.local`), `functions/main.py` (trigger Firestore memakai `database=database_id` dan `set_user_role` tidak diekspos saat `is_staging=True`), serta frontend `lib/functions/name.ts` dan `apphosting.staging.yaml` (`NEXT_PUBLIC_FUNCTIONS_PREFIX=zarqa-staging`). Guard `next.config.ts` juga sudah disesuaikan untuk model satu project (`zarqa-erp-system`).

Workflow manual `.github/workflows/deploy-staging-functions.yml` sudah disiapkan tetapi **belum dijalankan**. Urutannya:

Pemeriksaan 21 Desember 2026: identitas runtime dan wadah secret staging sudah dibuat. Empat secret data gudang GitHub `staging` telah diisi dari foto pemilik; secret header webhook Biteship staging juga memiliki versi aktif. Versi Midtrans dan Biteship live yang sempat masuk ke wadah staging telah dinonaktifkan dan dipindahkan ke secret ZARQA Production terpisah. Keempat secret provider staging sudah aktif; Midtrans Sandbox Server Key lolos autentikasi GET status order acak. Binding Firestore runtime hanya mengizinkan database `zarqa-staging`; CI memiliki `iam.serviceAccountUser` hanya pada identitas runtime ini. Auto-review menolak penambahan `roles/cloudfunctions.developer` dan `roles/cloudscheduler.admin` tingkat project ke CI karena izin itu juga mencakup aplikasi lain. Pemilik telah memahami risiko lintas aplikasi. Auto-review masih mensyaratkan persetujuan eksplisit atas role, akun CI penerima, dan cakupan seluruh project sebelum grant IAM sementara.

1. `scripts/staging-preflight.cjs --ci` memeriksa target, lalu `functions/tests/test_firestore_target.py` menjalankan discovery `main.py` dengan env staging. Tes gagal bila ada trigger Firestore di luar `zarqa-staging`, fungsi yang tidak berjalan sebagai service account runtime staging, atau `set_user_role` ikut terdaftar.
2. Setelah OIDC, CI memastikan database `zarqa-staging` ada di `asia-southeast2`, service account runtime `zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com` sudah dibuat, dan keempat secret provider staging (lihat di bawah) memiliki versi aktif.
3. `--write-functions-env` menulis `functions/.env.staging` di runner saja, berisi tepat `ZARQA_APP_ENVIRONMENT=staging`, `ZARQA_FIRESTORE_DATABASE=zarqa-staging`, `MIDTRANS_IS_PRODUCTION=false`, dan `BITESHIP_AUTO_RECONCILE=false`, ditambah data gudang bila diisi (lihat di bawah). Guard menolak bila `functions/.env`, `.env.zarqa-erp-system`, `.env.default`, atau `.env.staging` sudah ada, karena dua berkas pertama juga terbaca oleh deploy produksi project ini.
4. Deploy memakai `--project staging` (alias, agar Firebase CLI memuat `.env.staging`) dan `--only functions:zarqa-staging`. Jangan menambah `--force`: Firebase CLI hanya menghapus fungsi di codebase `zarqa-staging`, dan tanpa `--force` mode non-interaktif berhenti alih-alih menghapus.
5. Postcheck `--functions-postcheck` membaca `gcloud functions list` dan gagal bila fungsi berawalan `zarqa-staging-` tidak berlabel codebase staging, tidak berjalan sebagai service account runtime staging, tidak membawa keempat env di atas, tidak mengikat tepat empat secret staging, menyimpan kunci provider sebagai env biasa, memiliki trigger Firestore ke database lain, atau memuat `set_user_role`. Fungsi aplikasi lain diabaikan dan tidak diubah.

Selama staging, `functions/main.py` memasang `service_account` khusus lewat `set_global_options`. Fungsi staging tidak berjalan sebagai service account compute default, yang biasanya memiliki Editor di seluruh project. Fungsi staging hanya membutuhkan Firestore; Storage dan Auth Admin tidak dipakai karena `set_user_role` tidak dideploy.

### Data gudang staging

Pickup Biteship membutuhkan kontak dan alamat gudang asal. Data ini berisi nama dan nomor telepon, jadi disimpan sebagai **secret environment GitHub `staging`**, bukan di repository, agar tersamarkan di log CI. Isi keempatnya sekaligus atau kosongkan semuanya:

| Secret environment `staging` | Ditulis ke env fungsi | Validasi |
|---|---|---|
| `ZARQA_STAGING_ORIGIN_CONTACT_NAME` | `BITESHIP_ORIGIN_CONTACT_NAME` | Minimal 2 karakter |
| `ZARQA_STAGING_ORIGIN_CONTACT_PHONE` | `BITESHIP_ORIGIN_CONTACT_PHONE` | Nomor ponsel Indonesia (`08…`, `628…`, atau `+628…`); spasi dan tanda hubung dibuang |
| `ZARQA_STAGING_ORIGIN_ADDRESS` | `BITESHIP_ORIGIN_ADDRESS` | Minimal 10 karakter |
| `ZARQA_STAGING_ORIGIN_DISTRICT_ID` | `BITESHIP_ORIGIN_DISTRICT_ID` | ID area Biteship berformat `IDNP…IDNC…IDND…` (opsional `IDZ…`); ID simulasi `LOCAL-`/`DEMO-` ditolak |

Semua nilai maksimal 300 karakter dan tidak boleh berisi tanda kutip ganda, backslash, atau baris baru, karena ditulis dalam tanda kutip di `.env.staging`. Pesan error hanya menyebut nama input, tidak pernah nilainya. Bila sebagian saja yang diisi, workflow berhenti sebelum deploy; postcheck juga menolak fungsi dengan data gudang tidak lengkap atau area palsu.

Tanpa data gudang, staging tidak memakai ID area bawaan seperti produksi. Ongkir nyata ditolak dengan pesan "Area gudang belum dikonfigurasi untuk ongkir." dan pickup menolak karena data gudang belum tersedia; keduanya kembali ke klien sebagai `FAILED_PRECONDITION`. Data gudang tetap terlihat sebagai env fungsi bagi pemilik izin baca Cloud Functions di project.

### Secret provider staging

Nama secret di Secret Manager berlaku untuk seluruh project, jadi staging memakai nama sendiri. `set_global_options(secrets=...)` mengikat keempatnya ke setiap fungsi staging; semua fungsi staging memakai satu service account runtime, sehingga pengikatan per fungsi tidak menambah isolasi IAM.

| Secret Manager | Dibaca sebagai | Isi |
|---|---|---|
| `ZARQA_STAGING_MIDTRANS_SERVER_KEY` | `MIDTRANS_SERVER_KEY` | Server key Midtrans **sandbox**, berawalan `SB-Mid-server-`, dengan izin Write untuk Snap Checkout dan Core API serta Expire, Cancel, dan Refund (Settings > Access Keys). Tanpa izin Core API, VA, QRIS, dan e-wallet dijawab 403 |
| `ZARQA_STAGING_MIDTRANS_SIGNATURE_SECRET_KEY` | `MIDTRANS_SIGNATURE_SECRET_KEY` | Signature Secret Key Midtrans **sandbox** untuk verifikasi webhook; nilai terpisah dari Server Key pada key baru |
| `ZARQA_STAGING_BITESHIP_API_KEY` | `BITESHIP_API_KEY` | API key Biteship **testing**, berawalan `biteship_test.` |
| `ZARQA_STAGING_BITESHIP_WEBHOOK_SECRET` | `BITESHIP_WEBHOOK_SECRET` | Nilai acak baru untuk header `X-Zarqa-Biteship-Secret`, khusus staging |

`functions/shared/config.py` membaca nama `ZARQA_STAGING_*` hanya saat `ZARQA_APP_ENVIRONMENT=staging`, dan mengabaikan `MIDTRANS_SERVER_KEY` dan sejenisnya yang mungkin ada di project. Fungsi staging berhenti saat start bila `MIDTRANS_IS_PRODUCTION=true`, bila kunci Midtrans bukan sandbox, atau bila kunci Biteship bukan testing. Produksi dan emulator tetap membaca nama lama.

Untuk key Midtrans yang dibuat setelah pemisahan kredensial 28 Oktober 2026, ambil **Signature Secret Key** dari dashboard Sandbox Payment, bukan Server Key. Verifikasi webhook memakai `MIDTRANS_SIGNATURE_SECRET_KEY`; fallback ke Server Key hanya untuk akun lama yang kedua nilainya memang masih sama. Staging mewajibkan Signature Secret Key saat Server Key diisi. Client Key sandbox dipakai `snap.js` pada web sebagai `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` dengan `NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION=false` saat build App Hosting staging. Client Key memang tampak di browser; Server Key dan Signature Secret Key tidak boleh berada di variabel `NEXT_PUBLIC_*` atau repository.

Di dashboard Midtrans Sandbox (Settings › Payment), isi **Payment Notification URL** dengan `https://us-central1-zarqa-erp-system.cloudfunctions.net/zarqa-staging-midtrans_webhook` dan **Finish Redirect URL** dengan `https://zarqa-staging--zarqa-erp-system.asia-southeast1.hosted.app/orders`. Halaman `/orders` membuka pesanan dari `?order_id=` yang dikirim Midtrans. Kalau notifikasi terlambat, halaman pesanan pembeli tetap menanyakan status langsung ke Midtrans lewat `refresh_payment_status`.

Pembayaran selain kartu dibuat lewat Core API (`/v2/charge`), jadi nomor VA, kode bayar, dan QR tampil di halaman `/orders/<id>/pay` milik ZARQA. Kartu tetap lewat Snap. Ganti metode membuat transaksi baru `<order id>-<n>`: transaksi lama ditutup lewat `/v2/<id>/expire` dan dibaca ulang dulu sebelum tagihan baru dibuat. Pembeli bisa membatalkan pesanan yang belum dibayar lewat `cancel_unpaid_order`.

Buat secret dari mesin pemilik project, bukan dari CI, dan jangan simpan nilainya di repository atau log:

```powershell
gcloud secrets create ZARQA_STAGING_MIDTRANS_SERVER_KEY --project zarqa-erp-system --replication-policy automatic --labels app=zarqa,env=staging
```

Wadah secret telah dibuat; perintah contoh di atas hanya untuk proyek baru. Keempat secret provider staging sudah memiliki versi aktif. Server Key Sandbox terbukti mengautentikasi GET status order acak; ini belum membuktikan izin membuat transaksi Snap atau validitas webhook. Jangan menyalakan webhook dashboard sebelum URL Functions staging benar-benar terdeploy. Saat itu, buat webhook **khusus testing** dengan HTTPS URL fungsi `zarqa-staging-biteship_webhook`, event `order.status` dan `order.waybill_id`, Headers Signature Key `X-Zarqa-Biteship-Secret`, serta Headers Signature Secret yang sama dengan nilai secret staging. Saat pendaftaran, Biteship [mengirim POST kosong untuk memeriksa URL](https://help.biteship.com/hc/en-id/articles/64524184884889-How-to-Retry-Failed-Biteship-Webhooks); handler membalas 204 untuk probe ini tanpa mengubah order, sedangkan payload berisi data tetap memerlukan header rahasia yang benar. Handler saat ini mengabaikan `order.price`. Aktifkan retry dan periksa Events Log; uji dengan order simulasi testing setelah fungsi aktif. Biteship mengenakan biaya untuk Maps dan Rates bahkan pada testing mode, jadi jangan memanggilnya tanpa persetujuan biaya. Bila akun sandbox dipakai bersama aplikasi lain, buat webhook terpisah agar notifikasinya tidak tercampur.

Sebelum menjalankan workflow Functions staging pertama kali, pemilik project perlu menyetujui dan menyiapkan IAM berikut. Daftar ini adalah kandidat minimal; cocokkan dengan dokumentasi Cloud Functions gen2 dan pesan error Firebase CLI sebelum memberikan izin yang lebih luas.

| Identitas | Kandidat izin | Cakupan |
|---|---|---|
| Runtime `zarqa-staging-functions` (baru) | `roles/datastore.user` | Kondisi IAM `resource.name == "projects/zarqa-erp-system/databases/zarqa-staging"` atau berawalan `projects/zarqa-erp-system/databases/zarqa-staging/` |
| Runtime `zarqa-staging-functions` | `roles/logging.logWriter`, `roles/eventarc.eventReceiver` | Project; dibutuhkan untuk log dan trigger Firestore |
| Runtime `zarqa-staging-functions` | `roles/run.invoker` | Layanan Cloud Run fungsi staging, untuk Cloud Scheduler dan Eventarc |
| CI `zarqa-staging-deploy` | `roles/iam.serviceAccountUser` | Permanen hanya pada service account runtime `zarqa-staging-functions`; sementara dengan kondisi waktu pada akun compute default yang dipakai Cloud Build |
| CI `zarqa-staging-deploy` | `roles/cloudfunctions.developer` dan role kustom `zarqaStagingFunctionIamSetter` (`cloudfunctions.functions.setIamPolicy`) | Project, hanya sementara dengan kondisi waktu untuk deploy HTTPS Functions |
| CI `zarqa-staging-deploy` | `roles/cloudscheduler.admin` | Project, hanya sementara untuk empat fungsi terjadwal |
| CI `zarqa-staging-deploy` | Role kustom `zarqaStagingRunIamSetter` (`run.services.getIamPolicy`, `run.services.setIamPolicy`) | Binding per Cloud Run service `zarqa-staging-*`; tidak pada project |
| Runtime `zarqa-staging-functions` | Role kustom `zarqaStagingAiPush` (`aiplatform.endpoints.predict`, `cloudmessaging.messages.create`) | Project, tetap; disetujui pemilik 23 Desember 2026 untuk bantuan AI, promo otomatis, dan notifikasi HP. Produksi butuh role yang sama untuk `zarqa-functions` |
| Runtime `zarqa-staging-functions` | `roles/secretmanager.secretAccessor` | **Hanya** pada empat secret `ZARQA_STAGING_*` |
| CI `zarqa-staging-deploy` | `roles/secretmanager.viewer` | **Hanya** pada empat secret `ZARQA_STAGING_*`; Firebase CLI memeriksa versi dan policy secret. Bila CLI meminta `setIamPolicy` meski akses runtime sudah ada, beri `roles/secretmanager.admin` pada keempat secret itu saja |

Izin Cloud Functions dan Scheduler di atas berlaku di seluruh project; kondisi waktu `request.time < timestamp(...)` membatasi durasi, bukan nama resource. Firebase CLI juga membutuhkan `firebase.projects.get` (ditambahkan pada role kustom Rules CI) dan `iam.serviceAccounts.actAs` pada akun compute default yang memiliki Editor, karena akun itu dipakai sebagai **build** service account. Grant `actAs` hanya kepada CI staging, pada resource service account tersebut, dengan masa berlaku singkat; cabut setelah deploy. Semua 41 fungsi yang tercipta telah diperiksa memakai `zarqa-staging-functions` sebagai **runtime** service account. Jangan beri grant `actAs` ini permanen atau di tingkat project.

Workflow menolak project, config, prefix, codebase, database, runtime identity, atau secret staging yang tidak sesuai sebelum deploy. Tepat sebelum deploy, workflow menyimpan sidik jari Functions dan job Scheduler aplikasi lain di `us-central1`; langkah `always()` membandingkannya sesudah deploy, termasuk bila langkah deploy gagal. Perbedaan membuat CI merah dan perlu investigasi sebelum deploy ulang. Pemeriksaan pascadeploy ini mendeteksi perubahan, bukan membatalkan perubahan yang sudah terlanjur terjadi. Review perubahan workflow dan konfigurasi staging tetap wajib sebelum menjalankannya.

Jika pembuatan Functions berhasil tetapi Firebase CLI gagal memasang invoker Cloud Run, jalankan workflow manual `reconcile-staging-functions-invokers.yml` dari `main`. Workflow itu membaca inventaris live dan hanya menerima tepat 24 fungsi HTTPS, 4 fungsi scheduler, serta 17 trigger Firestore dengan label, database, dan runtime SA staging yang benar. Hanya 24 layanan HTTPS diberi `allUsers` sebagai `roles/run.invoker`; 4 layanan scheduler dan 17 trigger hanya diberi invoker pada SA runtime staging. Trigger baru tanpa invoker itu gagal diam-diam dengan 403, seperti `on_shop_message_created` sampai 23 Desember 2026. CI juga butuh `zarqaStagingRunIamSetter` pada layanan yang baru. Workflow lalu memeriksa policy dan menguji healthcheck 200, probe kosong Biteship 204, serta payload webhook tanpa rahasia 401. Jangan menandai deploy selesai hanya karena kode Functions aktif; URL HTTPS harus lolos tes ini.

Setelah IAM dan keempat secret siap:
1. Jalankan workflow dari `main`, lalu panggil `zarqa-staging-healthcheck` dan periksa log tidak ada akses ke database `(default)`.
2. Isi data gudang staging (lihat bagian berikut) sebelum menguji ongkir atau pickup nyata.
3. Fungsi berjalan di `us-central1` sementara database staging ada di `asia-southeast2`. Trigger Firestore tetap berada di region database, tetapi setiap baca/tulis menyeberang region. Ukur latensinya sebelum memutuskan memindahkan region fungsi staging (perubahan region juga menyentuh `lib/firebase/client.ts`).
4. Uji bahwa checkout, webhook, dan scheduler tidak menyentuh database default atau pengguna aplikasi lain. Setelah itu baru jalankan rollout App Hosting staging.

RTDB tetap tidak disentuh. Jika fitur baru benar-benar memakainya, buat instance khusus dan rules khusus setelah desain data serta biaya disetujui.

## Pemulihan

Jika deploy indeks atau Rules gagal, baca log job dan identifikasi langkah yang selesai. Periksa indeks di database `zarqa-staging` dan release Rules untuk `cloud.firestore/zarqa-staging` serta `firebase.storage/zarqa-erp-system-staging`. Ulangi hanya job gagal dari commit yang lulus CI setelah penyebabnya diperbaiki. Untuk rollback Rules, terbitkan lagi berkas rules dari commit staging terakhir yang sehat melalui workflow Rules. Jangan mengubah indeks, ruleset, atau bucket aplikasi lain.

**Rollback web staging.** Jalankan workflow `Deploy ZARQA staging web` dari `main` dan isi `rollback_to` dengan SHA lengkap rilis sehat sebelumnya. Workflow menolak commit yang belum pernah dirilis dengan sukses, memakai ulang build yang sudah ada, lalu menjalankan smoke test yang sama. Untuk kembali ke versi terbaru, isi `rollback_to` dengan SHA rilis terbaru; menjalankan ulang tanpa isian tidak membuat rollout baru untuk commit yang sudah pernah dirilis. Rollback web tidak mengubah Functions, Rules, atau indeks, jadi pastikan versi lama masih cocok dengan ketiganya. Grant sementara `zarqaStagingAppHostingRollout` tetap diperlukan. Latihan pertama belum dijalankan.

**Alert staging.** `ops/staging-alerts.json` berisi tiga alert: error Functions, error web, dan job terjadwal yang gagal. Belum ada yang dipasang. Pemilik membuat notification channel (misalnya email) di Cloud Monitoring, lalu menjalankan `node scripts/staging-alerts.cjs projects/zarqa-erp-system/notificationChannels/<nomor>` untuk melihat rencana dan mengulanginya dengan `--apply` untuk memasang. Skrip hanya menyentuh alert dengan nama yang ada di berkas itu.

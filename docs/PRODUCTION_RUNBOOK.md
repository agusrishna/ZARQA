# Runbook produksi

Produksi ZARQA memakai project Firebase sendiri, **`zarqa-webshop`**, keputusan pemilik pada 22 Desember 2026. Staging tetap di `zarqa-erp-system` dan dijelaskan di [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md).

**Status:** belum ada yang dibuat atau dirilis di `zarqa-webshop`. Dokumen ini adalah rencana. Setiap langkah yang mengubah project itu menunggu pemilik menyatakan siap produksi.

## Pengaman yang sudah aktif

- `firebase.json` adalah konfigurasi produksi. Hook `scripts/refuse-shared-deploy.cjs` menolak deploy Firestore, Storage, dan Functions dari berkas itu ke project selain `zarqa-webshop`. Sebelumnya `firebase deploy` biasa akan menimpa Rules aplikasi lain di project bersama.
- Workflow `deploy-production.yml` hanya bisa dijalankan manual dari `main`, hanya untuk commit yang CI-nya hijau, dan berhenti selama environment GitHub `production` belum diisi.
- Functions produksi hanya jalan di `zarqa-webshop` dan menolak menyala bila kunci bukan kunci live, `MIDTRANS_IS_PRODUCTION` bukan `true`, atau ada secret maupun data gudang yang kosong (`functions/shared/config.py`).
- Build web produksi berhenti bila memakai emulator, kunci atau resource staging, alamat toko belum diisi, atau halaman legal masih draf (`lib/productionEnvironment.ts`).
- Keterbatasan: Midtrans bisa memberi Client Key Sandbox tanpa awalan `SB-`, jadi awalan saja tidak cukup. Build menolak Client Key yang sama dengan staging; Client Key Sandbox lain tidak terdeteksi sampai uji pembayaran.
- Situs hanya boleh diindeks mesin pencari bila `NEXT_PUBLIC_SITE_URL` diisi dan lingkungannya bukan staging. Selain itu semua halaman mengirim `X-Robots-Tag: noindex, nofollow`.

## Persiapan sekali

Pemilik mengerjakan langkah bertanda (P), karena menyangkut tagihan, kunci, atau izin.

1. (P) Ubah Environment type `zarqa-webshop` ke Production dan pasang billing dengan batas anggaran.
2. Buat Firestore `(default)` di `asia-southeast2` dengan delete protection dan PITR. **Lokasi tidak bisa diganti setelah dibuat.**
3. Buat bucket Storage bawaan di `asia-southeast2`, Web App yang tertaut ke bucket itu, dan App Check. Aktifkan Auth email dan password.
4. Buat akun layanan terpisah untuk CI, web, dan Functions. Akun Functions harus bernama `zarqa-functions` dan butuh `roles/run.invoker` pada setiap layanan trigger Firestore dan scheduler; tanpa itu trigger gagal dengan 403 walau statusnya `ACTIVE`. Untuk notifikasi HP dan bantuan AI, akun itu juga butuh `cloudmessaging.messages.create` dan `aiplatform.endpoints.predict`, dan API FCM serta Vertex AI harus aktif. Buat juga pool OIDC yang hanya menerima repo ini, branch `main`, dan environment `production`.
5. (P) Buat environment GitHub `production` dengan pemilik sebagai penyetuju wajib, lalu isi:
   - variabel `FIREBASE_PRODUCTION_PROJECT=zarqa-webshop`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT`;
   - secret `ZARQA_PRODUCTION_ORIGIN_CONTACT_NAME`, `ZARQA_PRODUCTION_ORIGIN_CONTACT_PHONE`, `ZARQA_PRODUCTION_ORIGIN_ADDRESS`, dan `ZARQA_PRODUCTION_ORIGIN_DISTRICT_ID`.
6. (P) Isi empat secret di Secret Manager `zarqa-webshop`: `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY`, `BITESHIP_API_KEY`, dan `BITESHIP_WEBHOOK_SECRET`. Secret `ZARQA_PRODUCTION_*` di project lama tidak otomatis ikut.
7. (P) Beli domain, lalu daftarkan di App Hosting, Auth, App Check, dan Midtrans.
8. Buat akun owner baru di produksi dan beri klaim `zarqa_roles`. Akun staging tidak ikut pindah.
9. Buat backend App Hosting `zarqa-web` di `asia-southeast1` dengan environment `production` dan Web App tertaut, **tanpa** menautkan repo GitHub. Repo yang tertaut bisa rilis sendiri tanpa melewati pemeriksaan.
10. Buat bucket privat `zarqa-webshop-web-source` di `asia-southeast1` yang menghapus objek setelah 14 hari. CI hanya boleh membuat objek; akun web hanya boleh membaca.
11. Pasang kebijakan pembersihan Artifact Registry untuk Functions di `us-central1` (`firebase functions:artifacts:setpolicy`). Tanpa ini, CLI bisa melaporkan gagal walau Functions sudah terpasang.

## Urutan rilis

Semua lewat `deploy-production.yml`, satu target setiap kali:

1. **`indexes`**, lalu tunggu semua indeks `READY`. Target lain menolak jalan sebelum itu.
2. **`rules`**.
3. **`functions`**. Workflow memeriksa akun layanan dan secret, menulis data gudang sementara, merilis, lalu memeriksa setiap function yang terpasang.
4. **`web`**. Isi dulu tiga nilai publik di `apphosting.production.yaml`. Halaman legal sudah disetujui pemilik pada 23 Desember 2026; bila isinya berubah, kembalikan `LEGAL_DRAFT` ke `true` sampai disetujui lagi. Workflow membangun commit itu, merilis, lalu memeriksa halaman, Midtrans live, dan sitemap.
5. Pasang alamat webhook `midtrans_webhook` dan `biteship_webhook` dari `zarqa-webshop` di dashboard Midtrans dan Biteship.
6. Uji satu pesanan kecil oleh pemilik sebelum toko dibuka.

Workflow ini belum pernah dijalankan. Yang sudah diuji baru skrip, pengaman, dan build web dengan nilai contoh.

Rollback web memakai build sehat sebelumnya: target `web` dengan SHA lengkap rilis lama di `rollback_to`. Rules dan Functions dikembalikan dengan merilis ulang commit sebelumnya yang CI-nya hijau. Indeks lama tidak perlu dihapus.

## Backup dan pemulihan

| Data | Perlindungan | Simpan |
|---|---|---|
| Firestore | PITR | 7 hari, per menit |
| Firestore | Backup harian | 7 hari |
| Firestore | Backup mingguan | 98 hari |
| Foto dan video (Storage) | Soft delete dan versioning | 30 hari |
| Akun login (Auth) | Ekspor manual oleh pemilik sebelum rilis besar | Tersandi, di luar repo |
| Kode, Rules, indeks | Git | Selamanya |

Usulan target: data yang hilang paling banyak 1 jam untuk kesalahan yang diketahui dalam 7 hari, dan toko pulih dalam 4 jam. PITR dan backup menambah biaya penyimpanan; pemilik menyetujuinya saat persiapan.

Perintah saat produksi disetujui (belum dijalankan):

```bash
gcloud firestore databases update --database='(default)' --project=zarqa-webshop --enable-pitr --delete-protection
gcloud firestore backups schedules create --database='(default)' --project=zarqa-webshop --recurrence=daily --retention=7d
gcloud firestore backups schedules create --database='(default)' --project=zarqa-webshop --recurrence=weekly --day-of-week=SUN --retention=14w
```

**Pemulihan selalu ke database baru**, tidak menimpa yang sedang dipakai:

1. Hentikan checkout. Biarkan webhook tetap menerima notifikasi.
2. Catat waktu terakhir data masih benar.
3. Pulihkan backup dengan `gcloud firestore databases restore --source-backup=<BACKUP> --destination-database=pulih-<tanggal> --project=zarqa-webshop`. Untuk titik waktu di dalam 7 hari terakhir, pakai clone dari PITR.
4. Bandingkan jumlah pesanan, stok, dan pembayaran dengan catatan Midtrans dan Biteship.
5. Salin kembali hanya data yang rusak, atau pindahkan aplikasi ke database hasil pemulihan. Pilihan kedua butuh perubahan kode, karena Functions produksi saat ini hanya menerima `(default)`.
6. Proses ulang permintaan hapus akun yang selesai setelah waktu backup. Tanpa langkah ini, data yang sudah dihapus muncul lagi.

**Latihan:** pulihkan satu backup ke database percobaan sebelum toko dibuka, lalu setiap tiga bulan. Catat tanggal, lama pemulihan, dan hasilnya di sini. Belum pernah dilakukan.

**Staging** (diperiksa 22 Desember 2026): `zarqa-staging` punya delete protection, tetapi belum punya PITR atau jadwal backup. Datanya data uji, jadi backup di sana opsional.

## Hapus akun

Pembeli mengajukan dari Pengaturan Akun. Job 15 menit menghapus data pribadi dan menyamarkan pesanan; lihat `functions/services/account_deletion.py`.

- Keputusan pemilik: akun hanya dihapus bila tidak ada sangkutan apa pun. Yang menahan: pesanan berjalan, retur atau masa pengajuannya, refund, pesanan lunas yang batal tanpa refund, pembayaran yang diperiksa, jeda COD, dan akses staf.
- Selama permintaan menunggu, checkout akun itu ditutup.
- Login Firebase dihapus hanya di project yang khusus ZARQA. Di staging login dibiarkan dan tidak dibaca, karena Auth dipakai bersama aplikasi lain. Di produksi, akun layanan Functions butuh izin membaca dan menghapus akun Auth; tanpa itu permintaan tertahan di status `processing`.
- Rules menolak permintaan dari akun yang memegang klaim staf.
- Akun layanan Functions butuh izin membaca daftar dan menghapus objek di bucket ZARQA. Tanpa izin itu, permintaan berhenti di status `photos` dan dicoba lagi. Runtime staging sudah punya izin itu lewat role kustom `zarqaStagingPhotoCleaner`; produksi butuh yang setara.

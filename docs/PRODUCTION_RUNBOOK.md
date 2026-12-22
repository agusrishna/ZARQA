# Runbook produksi

Produksi ZARQA memakai project Firebase sendiri, **`zarqa-webshop`**, keputusan pemilik pada 22 Desember 2026. Staging tetap di `zarqa-erp-system` dan dijelaskan di [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md).

**Status:** belum ada yang dibuat atau dirilis di `zarqa-webshop`. Dokumen ini adalah rencana. Setiap langkah yang mengubah project itu menunggu pemilik menyatakan siap produksi.

## Pengaman yang sudah aktif

- `firebase.json` adalah konfigurasi produksi. Hook `scripts/refuse-shared-deploy.cjs` menolak deploy Firestore, Storage, dan Functions dari berkas itu ke project selain `zarqa-webshop`. Sebelumnya `firebase deploy` biasa akan menimpa Rules aplikasi lain di project bersama.
- Workflow `deploy-production.yml` hanya bisa dijalankan manual dari `main`, hanya untuk commit yang CI-nya hijau, dan berhenti selama environment GitHub `production` belum diisi.
- Situs hanya boleh diindeks mesin pencari bila `NEXT_PUBLIC_SITE_URL` diisi dan lingkungannya bukan staging. Selain itu semua halaman mengirim `X-Robots-Tag: noindex, nofollow`.

## Persiapan sekali

Pemilik mengerjakan langkah bertanda (P), karena menyangkut tagihan, kunci, atau izin.

1. (P) Ubah Environment type `zarqa-webshop` ke Production dan pasang billing dengan batas anggaran.
2. Buat Firestore `(default)` di `asia-southeast2` dengan delete protection dan PITR. **Lokasi tidak bisa diganti setelah dibuat.**
3. Buat bucket Storage di `asia-southeast2`, Web App, dan App Check. Aktifkan Auth email dan password.
4. Buat akun layanan terpisah untuk CI, Functions, dan web, serta pool OIDC yang hanya menerima repo ini, branch `main`, dan environment `production`.
5. (P) Buat environment GitHub `production` dengan pemilik sebagai penyetuju wajib, lalu isi `FIREBASE_PRODUCTION_PROJECT=zarqa-webshop`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, dan `GCP_DEPLOY_SERVICE_ACCOUNT`.
6. (P) Isi secret Midtrans Production dan Biteship live di `zarqa-webshop`. Secret `ZARQA_PRODUCTION_*` di project lama tidak otomatis ikut.
7. (P) Beli domain, lalu daftarkan di App Hosting, Auth, App Check, dan Midtrans.
8. Buat akun owner baru di produksi dan beri klaim `zarqa_roles`. Akun staging tidak ikut pindah.

## Urutan rilis

1. **Indeks:** jalankan `deploy-production.yml` dengan target `indexes`, lalu tunggu semua indeks `READY`.
2. **Rules:** workflow yang sama dengan target `rules`.
3. **Functions:** belum punya workflow. Yang harus selesai lebih dulu:
   - Ikat secret produksi dan akun layanan khusus di `functions/main.py`. Saat ini hanya staging yang mengikat secret.
   - Tolak start bila kunci bukan kunci live, `MIDTRANS_IS_PRODUCTION` bukan `true`, atau data gudang kosong. `functions/shared/config.py` masih punya ID area asal bawaan di luar staging.
4. **Web:** belum punya workflow. Butuh backend App Hosting produksi dan pengaman build di `next.config.ts` yang menolak emulator, kunci sandbox, atau resource staging. Isi `NEXT_PUBLIC_ZARQA_ENVIRONMENT=production` dan `NEXT_PUBLIC_SITE_URL` dengan alamat toko.
5. Uji satu pesanan kecil oleh pemilik sebelum toko dibuka.

Rollback web memakai build sehat sebelumnya, seperti di staging. Rules dan Functions dikembalikan dengan merilis ulang commit sebelumnya yang CI-nya hijau. Indeks lama tidak perlu dihapus.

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

- Login Firebase dihapus hanya di project yang khusus ZARQA. Di staging login dibiarkan, karena Auth dipakai bersama aplikasi lain.
- Akun layanan Functions butuh izin membaca daftar dan menghapus objek di bucket ZARQA. Tanpa izin itu, permintaan berhenti di status `photos` dan dicoba lagi. Runtime staging sudah punya izin itu lewat role kustom `zarqaStagingPhotoCleaner`; produksi butuh yang setara.

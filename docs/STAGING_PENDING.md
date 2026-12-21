# Antrean deploy staging dari PR terbuka

Daftar ini mengumpulkan apa yang perlu diterbitkan ke staging (`zarqa-staging`) setelah tiap PR merge ke `main`. Semua deploy tetap lewat workflow manual di [STAGING_RUNBOOK.md](STAGING_RUNBOOK.md), dari branch default dan setelah CI `main` untuk SHA yang sama lulus. Hapus baris PR dari tabel ini begitu artefaknya sudah terbit di staging.

Diperbarui 21 Desember 2026.

**Status:** Functions staging untuk semua PR di bawah sudah terbit pada `766b2df` ([run](https://github.com/agusrishna/ZARQA/actions/runs/50736616557)), dan invoker Cloud Run sudah terekonsiliasi. Indeks/TTL ([run](https://github.com/agusrishna/ZARQA/actions/runs/50742469264)) dan Rules ([run](https://github.com/agusrishna/ZARQA/actions/runs/50742720149)) juga sudah terbit dari `49a24df`. Semua PR di tabel ini sudah terbit di staging; tabel disimpan sebagai catatan sampai status `READY` indeks baru diperiksa.

## Per PR

| PR | Indeks / TTL (`deploy-staging.yml`) | Rules (`deploy-staging-rules.yml`) | Functions (`deploy-staging-functions.yml`) | Catatan |
|---|---|---|---|---|
| [#68](https://github.com/agusrishna/ZARQA/pull/68) siaran pembeli | 1 indeks `preferences` | Ya | `on_broadcast_created` | |
| [#75](https://github.com/agusrishna/ZARQA/pull/75) stok & harga turun | Indeks `stock_alerts`, `wishlist` | Ya | `on_product_buyer_alerts` | |
| [#76](https://github.com/agusrishna/ZARQA/pull/76) poin loyalitas | — | Ya | `on_order_loyalty`, checkout | |
| [#77](https://github.com/agusrishna/ZARQA/pull/77) paket kembali | — | — | `record_returned_parcel_stock` | |
| [#79](https://github.com/agusrishna/ZARQA/pull/79) batas per pesanan | — | Ya | checkout | |
| [#83](https://github.com/agusrishna/ZARQA/pull/83) stok menipis | — | Ya (`zarqa_settings/stock`) | `on_stock_settings`, purge harian | |
| [#84](https://github.com/agusrishna/ZARQA/pull/84) batas per pembeli | Indeks `orders(userId, productIds)` | Ya | checkout | Checkout gagal sampai indeks selesai dibangun |
| [#89](https://github.com/agusrishna/ZARQA/pull/89) cabut akses staf | TTL `zarqa_access_revocations.expiresAt` | Ya | `require_role` (semua callable staf) | `set_user_role` tidak dideploy di staging, jadi pencabutan diuji lewat emulator |
| [#90](https://github.com/agusrishna/ZARQA/pull/90) stock opname | — | Ya | `record_product_stock_count` | |
| [#93](https://github.com/agusrishna/ZARQA/pull/93) riwayat opname (di atas #90) | Indeks collection group `stock_counts.createdAt` | Ya | `record_product_stock_count` | Halaman riwayat kosong/galat sampai indeks selesai |
| [#91](https://github.com/agusrishna/ZARQA/pull/91) tumpuk promo | — | — | checkout | |

PR tanpa artefak backend: #80 (CI), #81 (dokumen), #82 (tampilan & CSV), #85 (guard CI), #87 (dokumen), #92 (peringatan HPP, hanya web).

## Urutan yang disarankan

1. **Indeks dan TTL dulu.** Indeks baru butuh beberapa menit untuk dibangun; query yang memakainya gagal sebelum selesai. Jalankan `deploy-staging.yml` sekali setelah gelombang merge, lalu tunggu status indeks `READY`.
2. **Rules.** Satu kali `deploy-staging-rules.yml` untuk semua PR yang sudah merge.
3. **Functions terakhir.** Sudah terbit pada `766b2df`. Untuk merge berikutnya, jalankan ulang `deploy-staging-functions.yml` dari `main`, lalu `reconcile-staging-functions-invokers.yml` bila ada fungsi HTTPS atau scheduler baru.

## Yang tetap di luar kode

- Keempat secret provider staging sudah aktif. Webhook Biteship testing di dashboard dan ID area gudang masih dikonfirmasi pemilik lewat provider, bukan agen.

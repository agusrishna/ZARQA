# ZARQA web • prototype Rust

Lihat [rencana induk](../docs/GRANDPLAN.md#4-arsitektur-tujuan) untuk pembagian arsitektur saat ini. Next.js dan Python Firebase Functions menjadi jalur utama. Direktori ini menyimpan prototipe web Rust untuk pembanding dan tes. Pemakaian Rust pada inti transaksi bergantung pada hasil pengukuran.

## Build Windows

Gunakan Node dan npm dari proyek utama, Rust stable MSVC dengan Windows SDK, target wasm32-unknown-unknown, dan wasm-bindgen-cli yang cocok dengan Cargo.lock (0.2.130). Jalankan npm ci dari root pada instalasi baru. Bundler menggunakan dotenv dan esbuild dari instalasi npm root.

```powershell
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
.\rust\build.ps1
cargo test --locked
.\target\debug\zarqa.exe
```

Build script berpindah ke direktori rust dan memakai toolchain lokal di .rust-local bila tersedia. Dua perintah terakhir dijalankan dari direktori rust. Untuk toolchain lokal di sesi baru, dari root jalankan dahulu

```powershell
$env:CARGO_HOME="$PWD\.rust-local\cargo"
$env:RUSTUP_HOME="$PWD\.rust-local\rustup"
$env:Path="$env:CARGO_HOME\bin;$env:Path"
```

Web tersedia di http://127.0.0.1:3100. Pastikan NEXT_PUBLIC_USE_EMULATOR=true di .env.local saat build. Bundel menyimpan pilihan lingkungan sampai build berikutnya. Gunakan emulator Auth dan Firestore untuk uji dasar. Functions memerlukan konfigurasi terisolasi untuk mencegah panggilan provider nyata.

## Smoke test

Tutup server uji sebelumnya sebelum menjalankan tes. Tes menyalakan server sendiri. Perlu Chrome, JDK yang bekerja, dan playwright-core di .rust-local. Jalankan dari root repo dengan emulator lain berhenti.

```powershell
npm install --prefix .rust-local --no-save --ignore-scripts playwright-core
$env:NODE_PATH="$PWD\.rust-local\node_modules"
.\node_modules\.bin\firebase.cmd emulators:exec --only auth,firestore --project zarqa-erp-system "npm run seed && node rust/smoke.cjs"
```

Emulator sementara tidak mengimpor atau mengekspor data. Biarkan ZARQA_MOCK_FUNCTIONS kosong untuk pengujian dasar.

## Uji checkout lintas aplikasi tanpa biaya

Dari root repo, sesudah build Rust dan instalasi dependensi smoke test, jalankan perintah berikut di Windows. Python 3.12 dengan dependensi functions/venv, Chrome, Node dan JDK harus tersedia. Pastikan port 3100, 3101, 5001, 8080 dan 9099 bebas.

```powershell
powershell.exe -NoProfile -File scripts/phase1.ps1
```

Runner memakai salinan kode di .rust-local/e2e tanpa berkas kunci, proyek demo-zarqa dan provider mock. Tidak ada impor atau ekspor data. Jalankan ulang build Rust setiap selesai mengubah kode WASM. Jika JDK lokal tidak terdeteksi, set JAVA_HOME hanya di proses pengujian. Pada mesin pengembangan ini Python 3.12 kehilangan libffi-8.dll. Untuk pengujian, ZARQA_TEST_DLL_DIR diarahkan ke direktori DLL Python lokal yang kompatibel khusus venv demo. Instalasi Python lengkap tidak perlu variabel ini.

Hasil yang diharapkan mencakup 13 pemeriksaan Rules, login dan pembelian di Rust serta Next.js, notifikasi settlement, expire dan deny berulang, serta pembatasan akses fungsi staf. Lihat [rencana induk](../docs/GRANDPLAN.md) untuk batas verifikasi.


## Phase 2 • katalog dan sesi lokal

Saat mode emulator aktif, `node bundle.cjs` membuat `public/pkg/runtime.json` bersama SDK. Axum membaca ID proyek dari berkas tersebut saat mulai dan mengakses emulator pada loopback. Jalankan ulang server setelah mengganti konfigurasi. Rute /, /kategori, /kategori/[slug] dan /search menggunakan SSR Leptos. Harga dan stok produk tetap divalidasi lagi oleh Functions saat checkout.

- `src/catalog.rs` berisi model publik, komponen kartu dan tampilan yang sama untuk SSR dan hydration.
- `src/server/catalog.rs` membaca Firestore Emulator dengan proyeksi field, kursor dan batas 48 kartu per halaman. Pencarian membaca paling banyak delapan kelompok per permintaan. Gunakan tautan Berikutnya untuk melanjutkan. Pengurutan dan filter stok hanya mencakup halaman aktif.
- `src/server/sessions.rs` memakai Auth Emulator. Cookie HttpOnly berisi ID acak, status sesi tersimpan dalam memori proses selama 15 menit. Buka profil untuk menyinkronkan ulang sesi staf. Mulai ulang Axum menghapus seluruh sesi server.
- `src/app/` memisahkan checkout, pesanan dan Seller Center. Halaman akun, transaksi dan staf masih dirender di browser.

Uji melalui `scripts/phase1.ps1` dari root. Runner juga memanggil `scripts/phase2.cjs` dan menyimpan pratinjau mobile ke `.rust-local/e2e/catalog.png`. Gambar eksternal diblokir sehingga produk contoh menggunakan ilustrasi lokal. Mode selain emulator tetap menggunakan aplikasi CSR lama di Rust. Jangan gunakan verifikasi emulator untuk produksi.


## Phase 3 • tampilan pelanggan

`src/server/product.rs` mengambil data publik produk dan maksimum sepuluh ulasan. `src/detail.rs` merender halaman dan mengaktifkan pemilihan SKU. Teks opsional `sizeGuide` disimpan di dokumen produk. Jika kosong, halaman menjelaskan cara mengukur pakaian.

`node bundle.cjs` menjalankan `demo-art.cjs` saat mode lokal untuk menyiapkan ilustrasi SVG contoh di `public/pkg`. Pemetaan khusus galeri berlaku pada sepuluh URL Picsum dari seed. Foto produk HTTPS lain tetap ditampilkan sesuai data. Warna visual ZARQA memakai zamrud, gading, dan aksen emas.

Runner `scripts/phase1.ps1` juga memanggil `scripts/phase3.cjs`. Hasil pratinjau Chrome ada di `.rust-local/e2e/` dengan nama catalog.png, detail-390.png, detail-1440.png, cart.png dan checkout.png.


## Buku alamat dan checkout

Pembeli dapat menambah alamat pertama saat checkout, mengedit atau menghapus alamat, dan memilih alamat utama. Perubahan tujuan memicu perhitungan ulang ongkir. Checkout memeriksa ulang total sebelum memproses pesanan.

Di emulator, isi wilayah dan kode pos secara manual. Aplikasi membuat ID kecamatan dengan awalan `LOCAL-`. ID ini hanya berlaku untuk ongkir simulasi. Di luar emulator, formulir masih membutuhkan ID kecamatan asli secara manual.

Jalankan `cargo test --locked --offline` dari direktori rust untuk menguji buku alamat serta checkout keranjang dan beli langsung di memori. Dari direktori functions, jalankan `python -m pytest tests/test_local_shipping.py` untuk memeriksa pemblokiran ID simulasi dengan HTTP tiruan.

## Pemeriksaan build rilis

Jalankan `scripts/release-check.ps1` dari PowerShell setelah dependensi Rust, Node, dan `functions/requirements-dev.txt` tersedia. Skrip menguji build produksi Next.js, membuat build Axum dan WASM dengan profil rilis, lalu menjalankan Chrome dan Firebase Emulator pada proyek demo. Hasil ukuran aset dan sampel durasi lokal tersimpan di `.rust-local/e2e/release-metrics.json`.

Gunakan `rust/build.ps1 -Release` untuk menyiapkan aset rilis. Perintah ini membuat WASM dan JavaScript versi gzip bersama berkas aslinya.

## Menyiapkan staging

Staging sekarang direncanakan di project Firebase `zarqa-erp-system` dengan Firestore bernama `zarqa-staging`. `bundle.cjs` membaca `NEXT_PUBLIC_FIREBASE_DATABASE_ID` dan `NEXT_PUBLIC_FUNCTIONS_PREFIX`, lalu Axum dan adaptor web memakai database yang sama. Build maupun server menolak mode live pada project bersama itu bila database bukan `zarqa-staging`. Mode live belum dijalankan terhadap staging, dan adaptor web masih membaca klaim `role`, bukan `zarqa_staging_role`, sehingga halaman staf belum bisa dipakai di sana.

Axum menggunakan konfigurasi proyek yang sama dengan browser. Untuk katalog dan detail produk, Axum membaca Firestore publik melalui HTTPS dengan Firebase Security Rules dan tanpa akun layanan. Sesi server Seller Center yang memakai emulator tetap khusus lokal. Saat menjalankan Axum di belakang proxy staging kelak, set `ZARQA_LISTEN_ADDR` ke alamat dan port internal yang dipetakan proxy. Tinjau target database dan indeks aktif sebelum verifikasi katalog, filter pesanan, dan status kurir menggunakan akun uji.

Pemeriksaan build rilis juga membuat `.rust-local/e2e/catalog-load.json`. Laporan berisi uji HTTP read-only pada katalog, pencarian, dan detail produk dengan 8 serta 24 permintaan paralel terhadap Firestore Emulator.

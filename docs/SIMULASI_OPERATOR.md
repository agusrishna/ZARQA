# Simulasi operator seller: seberapa rumit Seller Center?

23 Desember 2026, skill mirofish-zarqa. Angka layar **diukur** di salinan lokal dengan data contoh (HP 390x844 dan komputer 1280x800). Skor, karakter, dan hasil ronde **perkiraan AI**, bukan uji ke orang asli. Jumlah ketukan dari awal sampai selesai per pekerjaan belum diukur.

## Yang diukur
- 34 halaman seller dibuka. Beranda: 25 link. Menu "Saya": 23 link. Menu atas di komputer: 17 pilihan.
- **Bar bawah HP: Beranda, Chat, Asisten, Pemasaran, Saya. "Pesanan" dan "Produk" tidak ada.**
- Tambah produk: tinggi sekitar 2 layar HP, sekitar 19 baris isian, 7 wajib.
- Uang: halaman Keuangan sekitar 3 layar HP dengan 6 submenu; menu "Saya" punya 4 pintu uang lagi dengan nama berbeda; "Refund dan biaya" berisi 20 isian (14 di antaranya tarif).
- Pemasaran: 10 alat. Lima di antaranya sama-sama soal potongan harga (Promo Otomatis, Voucher, Flash Sale, Diskon Toko, Paket & Kombo).
- Stok: 3 halaman terpisah (Stok menipis, Riwayat stock opname, Stok mati).
- Rincian pesanan menampilkan "Status: processing · Pembayaran: paid" (bahasa Inggris mentah).

## Skor kerumitan (1 gampang, 5 rumit)
| Pekerjaan | Skor | Dasar |
|---|---|---|
| Lihat dan proses pesanan | 2 | Daftar jelas, ada cetak massal; tapi tidak ada di bar bawah, rincian berbahasa campur |
| Balas chat | 1 | Ada di bar bawah, layar ringkas |
| Tambah produk | 4 | 19 baris isian, wajib dan tambahan bercampur |
| Buat promo | 4 | 5 alat mirip, pemilik harus tahu bedanya |
| Cek uang | 5 | Tersebar, istilah mirip, banyak baris Rp 0 |
| Kelola stok | 3 | 3 halaman |
| Pengaturan | 3 | Terpencar di bawah menu "Saya" |

## Karakter (ronde 1: hari pertama, ronde 2: seminggu, ronde 3: setelah disederhanakan)
| Karakter | Ronde 1 | Ronde 2 | Ronde 3 | Halangan utama |
|---|---|---|---|---|
| Pemilik yang merangkap semua | Bingung di uang | Hanya pakai pesanan, chat, produk | Lancar | Terlalu banyak pintu |
| Staf packing baru | Cari "Pesanan" di bar bawah | Hafal | Lancar | Letak menu |
| Admin chat | Lancar | Lancar | Lancar | Hampir tidak ada |
| Pembantu keuangan | Bingung | Masih tanya beda halaman | Cukup lancar | Istilah dan sebaran |
| Terbiasa Shopee Seller | Cukup lancar | Lancar | Lancar | Promo terpisah-pisah |

Pengaruh di ronde 2: staf bertanya ke pemilik; kalau pemilik sendiri tidak membuka halaman uang dan promo, halaman itu tidak dipakai siapa pun.

## Usulan penyederhanaan, urut manfaat (belum ada yang dikerjakan)
1. Bar bawah jadi **Beranda, Pesanan, Chat, Produk, Saya**. Pemasaran dan Asisten pindah ke Beranda.
2. Tambah produk: tampilkan isian wajib (ditambah tabel ukuran); sisanya dilipat di "Pengaturan tambahan".
3. Uang jadi **satu halaman "Uang"**: saldo, pemasukan, pengeluaran. Rekonsiliasi, tarif, dan refund manual masuk "Lanjutan".
4. Promo jadi satu tombol **"Buat promo"** dengan tiga pilihan: potongan harga, voucher, flash sale. Paket dan Promo Otomatis masuk "Lanjutan".
5. **Mode sederhana** (saklar): sembunyikan stok mati, opname, atribusi, log audit, artikel.
6. Ganti status bahasa Inggris di rincian pesanan.
7. Gabung 3 halaman stok jadi satu dengan tab.

Semua fitur tetap ada, hanya dipindah atau dilipat.

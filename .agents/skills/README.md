# Replica skills untuk ZARQA

Sumber: [Jakeschincariol/replica-skill](https://github.com/Jakeschincariol/replica-skill), commit `77c9436fb3d18c3d58169efb8caf4fe906b0dc51`, lisensi MIT pada `REPLICA-LICENSE`. Salinan project scoped ini mencakup 11 skill beserta template dan alatnya. `replica-recon` dan `replica-diff` dipakai untuk [pemetaan](../../replica/recon.md) dan [skor awal](../../replica/parity.md).

Instruksi pemilik dan [grandplan](../../docs/GRANDPLAN.md) menentukan arsitektur ZARQA. Contoh default Postgres, Stripe, dan platform hosting dalam skill bukan keputusan migrasi. Firebase, Midtrans, Biteship, Next.js, Python, dan batas satu toko tetap berlaku. Sebelum menjalankan skrip dari paket ini, baca kode dan batasi input pada data yang memang diizinkan.

## Audit keamanan

`security-best-practices` berasal dari [koleksi skill OpenAI](https://github.com/openai/skills/tree/main/skills/.curated/security-best-practices), dengan lisensi pada `security-best-practices/LICENSE.txt`. Gunakan untuk review kode Next.js, React, dan Python ZARQA ketika ada pekerjaan keamanan. Temuan harus diverifikasi pada kode dan diuji sebelum diperlakukan sebagai celah nyata. Skill ini tidak memberi izin untuk menyerang sistem pihak lain atau mengubah resource Firebase bersama.

## Hemat token

`zarqa-token-budget` ditulis khusus untuk repo ini: cara membaca, menjalankan perintah, dan menulis jawaban dengan token secukupnya. Salinan yang sama ada di `.claude/skills/zarqa-token-budget/` agar Claude Code memuatnya; ubah keduanya bersamaan.

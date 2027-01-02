# Demo daring

`python -m api.online` melayani web statis dan alur DE-01 (G1 sampai G3) dari satu alamat. Seluruh data sintetis dan tidak ada pesan yang dikirim ke petani.

## Cara kerja

- Alamat utama membuka halaman depan. Tombol **Coba demo** langsung membuka aplikasi tanpa daftar. Cookie acak membuka satu lab sementara milik pengunjung itu, jadi keputusan seorang juri tidak mengubah layar orang lain.
- Pengurus juga bisa membuat akun di `/masuk` dengan nama pengguna dan kata sandi, tanpa email. Menu di pojok kanan atas berisi profil, ganti kata sandi, ulang simulasi, dan keluar.
- Akun, sesi masuk, dan progres pesanan tiap akun disimpan di Supabase. Tanpa Supabase, login tetap berfungsi tetapi akun hilang saat server tidur atau dimulai ulang. Demo sekali klik tidak memerlukan basis data dan tetap jalan ketika Supabase putus.
- Lab demo disimpan dalam memori dan berkas sementara. Lab dilepas setelah 120 menit tanpa aktivitas, saat lebih dari 200 sesi aktif, atau saat server dimulai ulang. Jalankan satu proses saja.
- Saat Gemini dipilih, konfirmasi pesanan dan penolakan G1 dijalankan sebagai putaran agen (`agent/pilot.py`). Gemini memilih satu alat per langkah lewat function calling: membaca stok, memeriksa dokumen, memeriksa peta, mengusulkan kontak atau kunjungan, atau meminta arahan. Kode menolak pilihan yang melanggar urutan, kelayakan, atau jumlah kg, lalu Gemini memperbaikinya. Tidak ada alat untuk menyetujui G1, G2, atau G3.
- Gemini dibatasi 30 permintaan per sesi dan 300 per hari (UTC). Satu rencana agen dihitung empat permintaan. Satu permintaan dapat memakai sampai tiga percobaan ke Google. Saat kuota habis, aturan lokal tetap berjalan.
- Lab lokal `api.agent_lab` di port 8041 tetap khusus loopback.

| Variabel | Bawaan | Kegunaan |
|---|---|---|
| `GEMINI_API_KEY` | kosong | Kunci server. Jangan ditulis di repo. Tanpa kunci, hanya aturan lokal yang aktif. |
| `GEMINI_MODEL` | kosong | Nama model, atau daftar berkoma sampai tiga. Daftar dicoba berurutan saat layanan penuh (429, 500, 503, atau waktu habis). |
| `SIAPEUDR_GEMINI_PER_SESSION` | 30 | Batas permintaan Gemini per pengunjung. |
| `SIAPEUDR_GEMINI_PER_DAY` | 300 | Batas permintaan Gemini seluruh demo. |
| `SIAPEUDR_SESSIONS` | 200 | Jumlah lab yang disimpan bersamaan. |
| `SIAPEUDR_SESSION_MINUTES` | 120 | Masa menganggur sebelum lab dilepas. |
| `SUPABASE_DB_URL` | kosong | Alamat Session pooler PostgreSQL di Supabase. Memuat kata sandi, jadi isi hanya di dasbor Render. |
| `PORT` | 8080 | Port server. |

## Menjalankan di komputer sendiri

```powershell
cd web
$env:NEXT_PUBLIC_ONLINE_LAB = 'true'; $env:NEXT_PUBLIC_AGENT_LAB = 'true'; $env:NEXT_PUBLIC_API_URL = ''
npm run build
cd ..
$env:HOST = '127.0.0.1'; $env:PORT = '8050'
python -m api.online
```

Buka `http://127.0.0.1:8050`. Uji dengan `python -m unittest qa.test_online qa.test_accounts -v`. Untuk ikut menguji penyimpanan, isi `SIAPEUDR_TEST_DB_URL` dengan alamat PostgreSQL kosong di komputer sendiri. Jangan memakai basis data Supabase yang sedang dipakai.

## Menyiapkan Supabase

1. Buat proyek di [Supabase](https://supabase.com/dashboard), paket Free, region Southeast Asia (Singapore).
2. Di dasbor proyek, atur ulang kata sandi database di **Database**, **Settings**, **Reset database password**. Pilih kata sandi acak yang hanya berisi huruf dan angka agar tidak perlu diubah di dalam alamat.
3. Tekan **Connect** di bagian atas, pilih **Session pooler**, lalu salin alamatnya. Bentuknya `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-<n>-ap-southeast-1.pooler.supabase.com:5432/postgres`. Jangan pakai **Direct connection**, karena alamat itu memakai IPv6 sedangkan Render memakai IPv4.
4. Ganti `[YOUR-PASSWORD]` beserta kurung sikunya dengan kata sandi tadi. Simpan sebagai `SUPABASE_DB_URL` di Render, menu **Environment**.

Tabel dibuat otomatis dari `supabase/migrations` saat server pertama tersambung. Tabel berada di skema `siapeudr`, terpisah dari `public`, dengan RLS aktif tanpa kebijakan. Kunci publik Supabase tidak bisa membaca isinya. Kata sandi akun disimpan sebagai hash Argon2 dan token sesi sebagai hash SHA-256.

Proyek Supabase gratis dijeda bila hampir tidak ada aktivitas database selama tujuh hari. Saat itu demo sekali klik tetap jalan, sedangkan login menampilkan pesan bahwa penyimpanan belum tersambung. Tekan **Restore** di dasbor Supabase untuk menyalakannya kembali. Membuka akun sekali beberapa hari menghasilkan aktivitas, tetapi Supabase tidak menyebut ambang pastinya.

## Memasang di Render

1. Push branch ini ke GitHub.
2. Di dasbor Render pilih New, Blueprint, lalu pilih repo. Render membaca `render.yaml` dan `Dockerfile`.
3. Isi `GEMINI_API_KEY` dan `SUPABASE_DB_URL` di dasbor saat diminta.
4. Buka `/healthz`, lalu jalankan alur sampai G3 dari jendela penyamaran.

Paket gratis Render tidur setelah 15 menit tanpa kunjungan dan perlu sekitar satu menit untuk bangun. `Dockerfile` belum dibangun di mesin pengembang, jadi periksa log build pertama.

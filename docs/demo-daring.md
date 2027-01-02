# Demo daring

`python -m api.online` melayani web statis dan alur DE-01 (G1 sampai G3) dari satu alamat. Seluruh data sintetis dan tidak ada pesan yang dikirim ke petani.

## Cara kerja

- Pengunjung tidak perlu login. Cookie acak membuka satu lab sementara miliknya sendiri, jadi keputusan seorang juri tidak mengubah layar orang lain.
- Lab disimpan dalam memori dan berkas sementara. Lab dilepas setelah 120 menit tanpa aktivitas, saat lebih dari 200 sesi aktif, atau saat server dimulai ulang. Jalankan satu proses saja.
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

Buka `http://127.0.0.1:8050`. Uji dengan `python -m unittest qa.test_online -v`.

## Memasang di Render

1. Push branch ini ke GitHub.
2. Di dasbor Render pilih New, Blueprint, lalu pilih repo. Render membaca `render.yaml` dan `Dockerfile`.
3. Isi `GEMINI_API_KEY` di dasbor saat diminta.
4. Buka `/healthz`, lalu jalankan alur sampai G3 dari jendela penyamaran.

Paket gratis Render tidur setelah 15 menit tanpa kunjungan dan perlu sekitar satu menit untuk bangun. `Dockerfile` belum dibangun di mesin pengembang, jadi periksa log build pertama.

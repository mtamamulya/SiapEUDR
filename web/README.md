# Ringkasan Gayo

Antarmuka ini berasal dari `eksperimen/dashboard-gayo` di `7ea568b`, berbasis C02 di `d1a1546`. [Panduan desain](DESIGN.md) memuat palet, font dan aset. Gunakan Node 24 dan dependensi sesuai lockfile. Contoh perintah berikut dijalankan dari direktori `web` di PowerShell. Semua variabel `NEXT_PUBLIC_*` dapat dibaca pengguna dan ditetapkan saat build. Hentikan server sebelum berganti mode dan buat build baru bila memakai `next start`.

## Simulasi dalam tab

```powershell
# Pada salinan baru, siapkan dependensi dari package-lock.json dengan npm ci.
$env:NEXT_PUBLIC_TEAM_API = "false"
$env:NEXT_PUBLIC_SYNTHETIC_LAB = "false"
$env:NEXT_PUBLIC_API_URL = ""
$env:NEXT_PUBLIC_DEMO_MODE = "true"
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Buka [ringkasan](http://127.0.0.1:3010/ringkasan). Mode simulasi memakai 100 lot sintetis. Pesanan yang dibuat selama pengujian tersimpan di memori tab sampai halaman dimuat ulang.

Untuk memeriksa perhitungan, buka **Tinjau usulan** pada pesanan DE-01. Hilangkan centang L088. Lima lot tersisa berpotensi menambah 1.400 kg sehingga masih kurang 100 kg. Pilihan di panel tinjauan hanya memengaruhi perhitungan dan daftar tinjauan Excel untuk penggunaan internal. Gunakan halaman Tugas untuk mensimulasikan keputusan G1 atas enam kasus.

## Unduhan Excel

Kelima laporan internal menggunakan Excel (.xlsx). Baris pertama berisi nama kolom, disusul satu baris per entri. Ringkasan memisahkan pesanan dan komposisi stok pada dua lembar jika ada pesanan. Unduhan stok dan pesanan mengikuti filter di layar, termasuk hasil pada halaman berikutnya. Daftar tinjauan hanya memuat pilihan yang dicentang. Draf tugas memuat seluruh kasus terkait dan catatan yang sudah disimpan.

Berkas dibuat di browser. Nama berkas simulasi berakhiran `-sintetis.xlsx` dan nama lembar memuat penanda simulasi. Pengunduhan tidak mengubah persetujuan G1, G2 atau G3. Impor tetap menggunakan CSV dan GeoJSON. Lampiran privat B03 mempertahankan isi dan jenis berkas yang dikirim server.

## Memeriksa halaman eksperimen

- **Stok & kebun**. Pilih kelompok Ditahan dan cari L095. Pilih baris untuk memusatkan peta pada P095, lalu buka detail kebun. Luas surat dan luas poligon berbeda. Tombol panah pada baris membuka rincian lot. Di ponsel, gunakan pilihan daftar dan peta.
- **Impor data**. Coba `../data/stok-demo.csv` atau `public/data/kebun-demo.geojson`. CSV menampilkan contoh isi. GeoJSON menampilkan bentuk sementara. Latar ilustrasi hanya berlaku untuk poligon demo. Peta jalan eksternal dinonaktifkan secara bawaan. Opsi `NEXT_PUBLIC_OSM_TILES=true` hanya berlaku untuk peta contoh. Berkas lokal tidak dipasangkan ke stok.
- **Pesanan**. Buat draf NL-02 dengan target 10 ton dan tenggat 30 Desember 2026. Pesanan itu memiliki 8.200 kg siap sebelum tenggat, sedangkan DE-01 memiliki 8.500 kg. Perhitungan setiap pesanan berdiri sendiri sampai ada alokasi.
- **Tugas**. Tinjau enam kasus simulasi DE-01 dan simpan catatan pengurus untuk satu kebun. Pindah ke kasus lain, lalu kembali. Catatan yang disimpan dapat diunduh dalam Excel. Memuat ulang tab menghapus draf lokal. Buka [Simulasi G1 & bukti](C03-UJI-LOKAL.md) untuk mencoba penolakan, penugasan ulang dan tinjauan. Perubahan hanya memengaruhi sesi demo.

## Lab sintetis dengan FastAPI

Jalankan `python -B -m api.preview` dari akar repo di terminal pertama. Di terminal kedua, dari `web`, gunakan perintah berikut.

```powershell
$env:NEXT_PUBLIC_DEMO_MODE = "false"
$env:NEXT_PUBLIC_TEAM_API = "false"
$env:NEXT_PUBLIC_SYNTHETIC_LAB = "true"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8033"
node --test lab-http.test.mjs
npm run dev -- --hostname 127.0.0.1 --port 3033
```

Buka [Tugas](http://127.0.0.1:3033/tugas) untuk membaca G1 dan jejak. Perubahan stok memerlukan alur pengujian tersendiri dalam [lab backend](../api/README.md).

## API tim B02 dan B03

Gunakan [server Riki](../api/README.md) dan [alur B03](../api/B03.md) dari commit yang sama. Web membaca status data dari `GET /v1/me`. Untuk uji sintetis siapkan basis data terpisah, sesi `MANAGER`, satu akun `FIELD` aktif dan `SIAPEUDR_DEMO_MODE=1` pada server. Jangan memakai basis data produksi. Contoh untuk server lokal yang telah disiapkan di port 8000, dari folder `web` berikut ini.

```powershell
$env:NEXT_PUBLIC_TEAM_API = "true"
$env:NEXT_PUBLIC_TEAM_DEMO = "true"
$env:NEXT_PUBLIC_DEMO_MODE = "false"
$env:NEXT_PUBLIC_SYNTHETIC_LAB = "false"
$env:SIAPEUDR_TEAM_ORIGIN = "http://127.0.0.1:8000"
npm run dev -- --hostname 127.0.0.1 --port 3036
```

1. Masuk di localhost dengan kode koperasi, nama pengguna dan kata sandi uji. Sesi Bearer hanya di memori tab. Tombol **Keluar** memanggil penghapusan sesi. Memuat ulang tab menghilangkan token lokal tanpa mencabut sesi server. Jangan meletakkan token atau kata sandi pada variabel `NEXT_PUBLIC_*`.
2. Buka **Stok & kebun**, lalu impor. Formulir **Impor sintetis ke server tim** mengunggah CSV stok dan GeoJSON contoh untuk validasi. Pilih konfirmasi untuk menulis batch. Pratinjau lokal di bawah formulir tetap terpisah.
3. Buat pesanan dengan anggaran, buka **Tugas**, pilih pesanan lalu konfirmasi pemeriksaan. Web memakai hasil `GET /orders/{id}/runs`, `/events` dan `/plans` untuk menampilkan G1 aktif, jejak dan usulan terbaru. Apabila stok berubah, jalankan ulang pemeriksaan. Usulan lot masih membutuhkan G2 untuk alokasi.
4. Tolak kontak dengan alasan, tinjau pengajuan penugasan yang baru dan setujui bila sesuai. Jika ada beberapa petugas aktif, pemilihan eksplisit `field_user_id` memerlukan API tim. Halaman belum menyediakan pemilih petugas.
5. Buka sesi petugas terpisah untuk menyimpan balasan dan mengunggah bukti sintetis ke kasus yang ditugaskan. Pengurus memeriksa lampiran secara privat dan mencatat alasan penerimaan atau penolakan. Muat ulang daftar melalui navigasi setelah perubahan dari pengguna lain.

Jalur B02/B03 memakai `/v1` pada origin web. `SIAPEUDR_TEAM_ORIGIN` hanya mengaktifkan penerusan lokal ke loopback saat build. Tanpa nilai itu, pengelola deployment perlu menyediakan routing satu origin sendiri. Variabel `NEXT_PUBLIC_API_URL` berlaku untuk klien C02 dan lab terpisah. Jangan mengaktifkan beberapa mode sekaligus. Peta API tim menggunakan geometri berdasarkan ID kebun dari server. Panel stok saat ini mengambil pemeriksaan per kebun dalam kelompok lima, sehingga perlu pengukuran untuk koperasi besar.

### Pengujian antarmuka

```powershell
node --test task-demo.test.mjs task-render.test.mjs team-api.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js .
```

`team-api.test.mjs` menguji adaptor B02/B03 dengan respons sintetis tiruan. `lab-http.test.mjs` hanya menguji layanan SQLite lokal yang dijalankan terpisah. Keduanya belum membuktikan interaksi browser dengan MongoDB, Gemini, izin G2, atau penerbitan G3 melalui server tim.

## Antarmuka • Fira

Mulai dari [C01](../docs/prd/PRD-Fira.md). Siapkan alur pengurus dan petugas dengan [contoh data API](../contoh-integrasi.json). Perlihatkan penolakan G1, perubahan pesanan, konflik 409, G2 dan G3. Pisahkan data tiruan dari mode rilis.

Koordinasikan kontrak dengan Riki. Uji layar 360 dan 1280 piksel. Sediakan gambar aplikasi yang berjalan untuk lampiran proposal dan poster.

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

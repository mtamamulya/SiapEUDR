# Ringkasan Gayo

Antarmuka ini berasal dari `eksperimen/dashboard-gayo` di `7ea568b`, berbasis C02 di `d1a1546`. [Panduan desain](DESIGN.md) memuat palet, font dan aset. Gunakan Node 24 dan dependensi sesuai lockfile. Contoh perintah berikut dijalankan dari direktori `web` di PowerShell. Semua variabel `NEXT_PUBLIC_*` dapat dibaca pengguna dan ditetapkan saat build. Hentikan server sebelum berganti mode dan buat build baru bila memakai `next start`.

## Simulasi dalam tab

```powershell
# Pada salinan baru, siapkan dependensi dari package-lock.json dengan npm ci.
$env:NEXT_PUBLIC_SYNTHETIC_LAB = "false"
$env:NEXT_PUBLIC_API_URL = ""
$env:NEXT_PUBLIC_DEMO_MODE = "true"
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Buka [ringkasan](http://127.0.0.1:3010/). Mode simulasi memakai 100 lot sintetis. Pesanan yang dibuat selama pengujian tersimpan di memori tab sampai halaman dimuat ulang.

Untuk memeriksa perhitungan, buka **Tinjau usulan** pada pesanan DE-01. Hilangkan centang L088. Lima lot tersisa berpotensi menambah 1.400 kg sehingga masih kurang 100 kg. Unduhan CSV hanya untuk tinjauan internal. Pilihan di panel tinjauan hanya memengaruhi perhitungan dan CSV. Gunakan halaman Tugas untuk mensimulasikan keputusan G1 atas enam kasus.

## Memeriksa halaman eksperimen

- **Stok & kebun**. Pilih kelompok Ditahan dan cari L095. Pilih baris untuk memusatkan peta pada P095, lalu buka detail kebun. Luas surat dan luas poligon berbeda. Tombol panah pada baris membuka rincian lot. Di ponsel, gunakan pilihan daftar dan peta.
- **Impor data**. Coba `../data/stok-demo.csv` atau `public/data/kebun-demo.geojson`. CSV menampilkan contoh isi. GeoJSON menampilkan bentuk sementara. Latar ilustrasi hanya berlaku untuk poligon demo. Peta jalan eksternal dinonaktifkan secara bawaan. Opsi `NEXT_PUBLIC_OSM_TILES=true` hanya berlaku untuk peta contoh. Berkas lokal tidak dipasangkan ke stok.
- **Pesanan**. Buat draf NL-02 dengan target 10 ton dan tenggat 30 Desember 2026. Pesanan itu memiliki 8.200 kg siap sebelum tenggat, sedangkan DE-01 memiliki 8.500 kg. Perhitungan setiap pesanan berdiri sendiri sampai ada alokasi.
- **Tugas**. Tinjau enam kasus simulasi DE-01 dan simpan catatan pengurus untuk satu kebun. Pindah ke kasus lain, lalu kembali. Catatan yang disimpan dapat diunduh dalam CSV. Memuat ulang tab menghapus draf lokal. Buka [Simulasi G1 & bukti](C03-UJI-LOKAL.md) untuk mencoba penolakan, penugasan ulang dan tinjauan. Perubahan hanya memengaruhi sesi demo.

## Lab sintetis dengan FastAPI

Jalankan `python -B -m api.preview` dari akar repo di terminal pertama. Di terminal kedua, dari `web`, gunakan perintah berikut.

```powershell
$env:NEXT_PUBLIC_DEMO_MODE = "false"
$env:NEXT_PUBLIC_SYNTHETIC_LAB = "true"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8033"
node --test lab-http.test.mjs
npm run dev -- --hostname 127.0.0.1 --port 3033
```

Buka [Tugas](http://127.0.0.1:3033/tugas) untuk membaca G1 dan jejak. Perubahan stok memerlukan alur pengujian tersendiri dalam [lab backend](../api/README.md).

## API tim

Setel kedua sakelar simulasi ke `false`. Gunakan URL server tim yang telah diverifikasi tanpa akhiran `/v1` untuk `NEXT_PUBLIC_API_URL`. Tanpa alamat, sesi yang sesuai, dan izin, halaman data pengurus tidak dibuka. Identitas sintetis tidak diterima di mode ini. Antarmuka tidak membuat kontrak pengunggahan, validasi, G2 maupun G3 sendiri.

## Antarmuka • Fira

Mulai dari [C01](../docs/prd/PRD-Fira.md). Siapkan alur pengurus dan petugas dengan [contoh data API](../contoh-integrasi.json). Perlihatkan penolakan G1, perubahan pesanan, konflik 409, G2 dan G3. Pisahkan data tiruan dari mode rilis.

Koordinasikan kontrak dengan Riki. Uji layar 360 dan 1280 piksel. Sediakan gambar aplikasi yang berjalan untuk lampiran proposal dan poster.

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

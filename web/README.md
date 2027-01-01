# Ringkasan Gayo

Eksperimen tampilan pengurus di branch lokal `eksperimen/dashboard-gayo`, berbasis C02. Dari direktori `web`, jalankan di PowerShell pada port terpisah.

```powershell
npm ci
$env:NEXT_PUBLIC_DEMO_MODE = "true"
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Buka [ringkasan](http://127.0.0.1:3010/). Mode simulasi memakai 100 lot sintetis. Pesanan yang dibuat selama pengujian tersimpan di memori tab sampai halaman dimuat ulang.

Untuk memeriksa perhitungan, buka **Tinjau usulan** pada pesanan DE-01. Hilangkan centang L088. Lima lot tersisa berpotensi menambah 1.400 kg sehingga masih kurang 100 kg. Unduhan CSV hanya untuk tinjauan internal. Simulasi ini tidak memberikan izin G1, mengirim pesan, ataupun mengubah stok.

## Memeriksa halaman eksperimen

- **Stok & kebun**. Pilih kelompok Ditahan dan cari L095. Pilih baris untuk memusatkan peta pada P095, lalu buka detail kebun. Luas surat dan luas poligon berbeda. Tombol panah pada baris membuka rincian lot. Di ponsel, gunakan pilihan daftar dan peta.
- **Impor data**. Coba `../data/stok-demo.csv` atau `public/data/kebun-demo.geojson`. CSV menampilkan contoh isi. GeoJSON menampilkan bentuk sementara. Latar ilustrasi hanya berlaku untuk poligon demo. Tombol lapisan peta bisa memuat petak peta jalan dari OpenStreetMap melalui internet.
- **Pesanan**. Buat draf NL-02 dengan target 10 ton dan tenggat 30 Desember 2026. Pesanan itu memiliki 8.200 kg siap sebelum tenggat, sedangkan DE-01 memiliki 8.500 kg. Perhitungan setiap pesanan berdiri sendiri sampai ada alokasi.
- **Tugas**. Tinjau enam kasus simulasi DE-01 dan simpan catatan pengurus untuk satu kebun. Pindah ke kasus lain, lalu kembali. Catatan yang disimpan dapat diunduh dalam CSV. Memuat ulang tab menghapus draf lokal. Penugasan petugas dan validasi bukti memerlukan layanan terpisah.

## Antarmuka • Fira

Mulai dari [C01](../docs/prd/PRD-Fira.md). Siapkan alur pengurus dan petugas dengan [contoh data API](../contoh-integrasi.json). Perlihatkan penolakan G1, perubahan pesanan, konflik 409, G2 dan G3. Pisahkan data tiruan dari mode rilis.

Koordinasikan kontrak dengan Riki. Uji layar 360 dan 1280 piksel. Sediakan gambar aplikasi yang berjalan untuk lampiran proposal dan poster.

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

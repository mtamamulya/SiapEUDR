# Ringkasan Gayo

Eksperimen tampilan pengurus di branch lokal `eksperimen/dashboard-gayo`, berbasis C02. Dari direktori `web`, jalankan di PowerShell pada port terpisah.

```powershell
npm ci
$env:NEXT_PUBLIC_DEMO_MODE = "true"
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Buka [ringkasan](http://127.0.0.1:3010/). Mode simulasi memakai 100 lot sintetis. Pesanan yang dibuat selama pengujian tersimpan di memori tab sampai halaman dimuat ulang.

Untuk memeriksa perhitungan, buka **Tinjau usulan** pada pesanan DE-01. Hilangkan centang L088. Lima lot tersisa berpotensi menambah 1.400 kg sehingga masih kurang 100 kg. Unduhan CSV hanya untuk tinjauan internal. Simulasi ini tidak memberikan izin G1, mengirim pesan, ataupun mengubah stok.

## Antarmuka • Fira

Mulai dari [C01](../docs/prd/PRD-Fira.md). Siapkan alur pengurus dan petugas dengan [contoh data API](../contoh-integrasi.json). Perlihatkan penolakan G1, perubahan pesanan, konflik 409, G2 dan G3. Pisahkan data tiruan dari mode rilis.

Koordinasikan kontrak dengan Riki. Uji layar 360 dan 1280 piksel. Sediakan gambar aplikasi yang berjalan untuk lampiran proposal dan poster.

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

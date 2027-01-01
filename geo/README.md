# Pemeriksaan spasial • Riki

[B01](../docs/prd/PRD-Riki.md) memakai Polygon GeoJSON WGS84 dengan urutan bujur lalu lintang dan `deed_ha` dari surat. Modul menghitung luas dengan EPSG:32647 dan memotong piksel di batas poligon. Grid kedua GeoTIFF sintetis harus sama agar irisan bisa dihitung.

Jalankan dari root proyek dengan Python 3.12.

```sh
python -m pip install -r requirements.txt
python -m geo.screening --plot P001 P091 P092 P093 P094 P095
python -m unittest qa.test_b01 qa.test_b01_inputs -v
```

Hilangkan `--plot` untuk memeriksa semua kebun. Untuk integrasi Python, gunakan `geo.screening.check_synthetic_plots(features, forest_path, loss_path)`.

Gunakan `validate_synthetic_inputs` bila hanya perlu memeriksa masukan. Pemeriksaan ini menolak kode kebun yang ambigu, dua input dari berkas yang sama, serta TIFF tanpa tanda `SYNTHETIC TEST DATA ONLY`. Pasangan v1.3 berukuran 400 × 400, dengan nilai tutupan 0 atau 1, tahun kehilangan 0, 20, 22 atau 23 dan NoData 255. Tanda ini membantu menghindari salah pilih berkas, tanpa membuktikan asal data. Gunakan `geo.reference` untuk JRC dan Hansen yang memiliki aturan tersendiri.

Keluaran JSON berisi luas poligon, persentase selisih dari surat, cakupan dan luas sinyal per layer, serta cakupan bersama dan luas irisan. Pada layer kehilangan, kode `0` berarti tidak ada kejadian dan kode tahun dihitung dari 2000. Tahun 2020 muncul dalam rincian tahunan, sedangkan luas sinyal dihitung dari tahun setelah 2020. `signal_ha` bernilai `null` ketika cakupan valid nol.

`UNKNOWN` menahan kebun dengan cakupan yang kurang pada salah satu layer. Dengan cakupan penuh, tutupan hutan, kehilangan setelah 2020, atau selisih luas di atas 10% memicu `REVIEW` dan menahan kebun. `CLEAR` berarti tidak ada sinyal dari pemeriksaan sintetis ini. Kode kebun duplikat dan raster sintetis dengan kode piksel yang tidak sesuai ditolak sebelum pemeriksaan.

Untuk metode, hasil, dan cara mengulang pemeriksaan dengan data JRC V4 dan Hansen v1.13, lihat [laporan uji sumber asli B01](../docs/B01-sumber-asli.md).

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

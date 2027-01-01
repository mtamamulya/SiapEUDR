# B01 dengan peta referensi asli

Pemeriksaan memakai 100 poligon contoh dari `data/kebun-demo.geojson` pada bujur 96,8005–96,8195° BT dan lintang 4,6205–4,6395° LU. Poligon tetap berupa data uji sintetis. Setiap peta diperiksa sendiri pada grid aslinya dan luas bagian piksel yang beririsan dengan poligon dihitung dalam EPSG:32647.

## Sumber data

- **JRC Global Forest Cover 2020 V4**, European Commission Joint Research Centre, DOI 10.2905/JRC.3KATEH8. Grid EPSG:4326 dengan 1/12.000 derajat per piksel. Kode `0` berarti nonhutan, `1` berarti hutan. GeoTIFF sumber tidak mendeklarasikan NoData. Saat portal JRC sementara tidak tersedia, piksel diambil dari COG yang dipublikasikan sebagai salinan byte-for-byte. Hanya jendela kolom 3.321.426 dan baris 904.146 dengan ukuran 588 × 588 piksel yang disimpan, tanpa resampling. [Katalog JRC](https://data.europa.eu/89h/cf7c49ea-8f00-4c5a-bd40-6f25dc341580) · [Publikasi mirror](https://source.coop/epoch/jrc-global-forest-cover-2020) · [COG sumber](https://data.source.coop/epoch/jrc-global-forest-cover-2020/v4/JRC_GFC2020_V4_COG.tif)
- **Hansen Global Forest Change v1.13 (2000–2025)**, Hansen/UMD/Google/USGS/NASA, CC BY 4.0. Unduhan berupa tile `10N_090E` utuh untuk `lossyear` dan `datamask`. Resolusi dari GeoTIFF adalah 0,00025° pada kedua sumbu. `lossyear` `0` berarti tidak ada kehilangan yang tercatat dan `1`–`25` berarti 2001–2025. Kode `21`–`25` dihitung sebagai indikasi setelah 2020. Hanya `datamask=1` yang masuk cakupan daratan yang dapat dinilai. Kode `0` menandai tanpa data dan `2` menandai perairan permanen. [Unduhan UMD](https://storage.googleapis.com/earthenginepartners-hansen/GFC-2025-v1.13/download.html) · [Katalog band](https://developers.google.com/earth-engine/datasets/catalog/UMD_hansen_global_forest_change_2025_v1_13) · [Lisensi](https://creativecommons.org/licenses/by/4.0/)

## Hasil aktual

| Sumber | Kebun tercakup penuh | `CLEAR` | `REVIEW` | `UNKNOWN` |
|---|---:|---:|---:|---:|
| JRC V4 | 100 | 100 | 0 | 0 |
| Hansen v1.13 | 100 | 94 | 6 | 0 |

JRC memberi 0 ha tutupan hutan 2020 di dalam 100 poligon contoh. Sebagai kontrol positif, piksel berkode `1` di sekitar poligon diuji dan menghasilkan `REVIEW`. Keenam poligon kontrol P001 dan P091–P095 juga tercakup penuh di Hansen. P001 mencatat sekitar 0,0767 ha kehilangan pada 2007, yang berada di luar periode indikator setelah 2020.

| Kebun | Tahun kehilangan setelah 2020 | Luas indikasi Hansen (ha) |
|---|---:|---:|
| P046 | 2023 | 0,0767 |
| P064 | 2022 | 0,2302 |
| P066 | 2024 | 0,2302 |
| P078 | 2023 | 0,3070 |
| P085 | 2024 | 0,1535 |
| P100 | 2021 | 0,0767 |

Luas indikasi Hansen berjumlah sekitar 1,0743 ha dalam poligon contoh. Angka tersebut adalah luas irisan dengan piksel sinyal, untuk penyaringan awal. `CLEAR` di tabel hanya berlaku untuk indikator pada peta yang diuji. Selisih luas surat P095 tetap merupakan temuan dari pemeriksaan luas kebun.

## Cara mengulang

Nama berkas yang dicari tes integrasi adalah `JRC_GFC2020_V4_Gayo.tif`, `Hansen_GFC-2025-v1.13_lossyear_10N_090E.tif`, dan `Hansen_GFC-2025-v1.13_datamask_10N_090E.tif`. Direktori unduhan lokal pada pengujian ini adalah `tmp/b01-asli` di workspace utama. Arahkan variabel di bawah ke direktori yang memuat ketiganya dan gunakan `.venv` proyek.

```powershell
python -m geo.reference jrc "$env:SIAPEUDR_B01_REFERENCE_DIR/JRC_GFC2020_V4_Gayo.tif"
python -m geo.reference hansen "$env:SIAPEUDR_B01_REFERENCE_DIR/Hansen_GFC-2025-v1.13_lossyear_10N_090E.tif" "$env:SIAPEUDR_B01_REFERENCE_DIR/Hansen_GFC-2025-v1.13_datamask_10N_090E.tif"
python -m unittest discover -s qa -v
```

Tambahkan `--plot P001 P091 P092 P093 P094 P095` untuk mengulang enam kontrol. Tes meliputi pemeriksaan piksel secara independen, kontrol hutan JRC, geometri di luar cakupan, kode kebun duplikat, pertukaran layer sintetis dan Hansen, serta grid yang keliru. Berkas `hasil-b01-sumber-asli.local.json` di direktori unduhan mencatat seluruh hasil per kebun, metadata sumber, ukuran, dan SHA-256 dari berkas lokal.

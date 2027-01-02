# API • Riki

[B02](../docs/prd/PRD-Riki.md) menyediakan sesi, impor stok, hasil pemeriksaan peta, riwayat panen, dan draf pesanan. [B03](B03.md) menambahkan pemeriksaan pesanan, persetujuan G1, tugas, tinjauan bukti privat, dan pilihan planner. Kontrak OpenAPI tersedia di `/openapi.json` dan Swagger UI di `/docs`. Contoh masukan pesanan ada di [contoh integrasi](../contoh-integrasi.json).

### Penyesuaian untuk Gayo

`GET /v1/me` menambahkan `is_demo` dari konfigurasi server. Versi frontend dan backend harus diselaraskan. Gunakan basis data uji terpisah dengan akun uji. Impor sintetis memerlukan `properties.synthetic=true` pada setiap poligon dan penanda TIFF B01. Hanya impor demo yang dapat mengasumsikan keterpisahan saat kolom itu tidak diisi. Nilai eksplisit `false` menahan lot. Untuk pengujian gunakan impor baru di basis data sementara karena lot lama dapat belum memiliki penanda `synthetic`.

Web membaca persetujuan dari `pending` pada run aktif dan mencocokkan versi dengan hasil `/plans`. Alur dan konfigurasi tersedia di [web](../web/README.md). B03 menggunakan aturan lokal A01 dan fungsi pemeriksaan A02 serta proposal A03. Jalur LangGraph, pemulihan A05, G2 dan G3 di bawah ini hanya berlaku di lab. Tidak ada sinkronisasi antara MongoDB dan SQLite.

## Lab lokal dengan data sintetis

Gunakan Python 3.12 dengan dependensi dari `requirements.txt` dan Node 24. Dari akar repo, jalankan salah satu perintah sesuai kebutuhan.

| Perintah | Perilaku |
|---|---|
| `python -B -m api.preview` | Pratinjau di `127.0.0.1:8033`. Skenario T03 menolak kontak dan menunggu G1 revisi 2. Tidak ada tugas aktif. Ikuti [panduan web](../web/README.md) untuk membaca data dan jejak. |
| `python -B -m qa.lab_walkthrough` | Membuat API dan basis data sementara tersendiri. Klien TypeScript membuat DE-01 dua kali dengan kunci yang sama. Penguji menjalankan keputusan sintetis hingga pratinjau privat menunggu G3. |
| `python -B -m unittest qa.test_backend_lab -v` | Menguji transaksi, peran, pemulihan, izin lama, G3, PDF dan GeoJSON dalam proses uji. |

### Apa yang terhubung

- `api.synthetic_gis` menjalankan B01 pada raster dan poligon sintetis. Lot impor dimulai dari versi 1. Hanya penerimaan bukti oleh pengurus yang menaikkan versi dan membuka penilaian ulang. Keterpisahan fisik mengikuti asumsi simulasi K03.
- `api.local` melayani GET profil, lot, hasil pemeriksaan, pesanan, izin aktif dan jejak. Server pratinjau hanya menerima koneksi loopback. Akses lintas origin dibatasi ke `http://127.0.0.1:3033`. Respons diberi penanda `X-SiapEUDR-Data: synthetic`.
- `writes=True` hanya digunakan dalam proses uji terisolasi untuk POST pesanan dan keputusan. Pengujian memanggil konfirmasi, penugasan, pemeriksaan jawaban, bukti, tinjauan, revisi tenggat dan pembuatan paket melalui metode Python bila kontrak HTTP belum ditetapkan.
- `qa.lab_walkthrough` menulis `tmp/lab/alur.json`, `openapi-lab.json` dan `rute-tertunda.json`. Daftar rute mengukur keberadaan operasi pada skema uji. Daftar ini tidak mengukur kelengkapan rute B02/B03 di api.main.
- Profil berupa aktor tetap untuk pengujian. Penyimpanan memakai SQLite sementara. Balasan Gemini dalam QA memakai respons tiruan, termasuk kegagalan 503. Tidak ada pengiriman pesan, pembuatan akun, unggahan nyata atau penerbitan eksternal.


## Menjalankan pengujian terisolasi

Jalankan dari root proyek dengan Python 3.12. Uji integrasi memulai `mongod` sendiri sebagai replica set satu node pada port lokal yang tersedia dan direktori data sementara. Setelah tes selesai, proses uji berhenti dan direktori sementara dibersihkan.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:SIAPEUDR_TEST_MONGOD = 'C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe'
.\.venv\Scripts\python.exe -m unittest qa.test_b02 -v
```

Gunakan jalur `mongod` yang terpasang di mesin. Tes integrasi juga memakai `mongod` dari `PATH` jika variabel kosong. Tanpa executable, pemeriksaan kontrak OpenAPI tetap berjalan dan tes MongoDB dilaporkan sebagai dilewati.

## Menjalankan API secara lokal

Siapkan replica set tersendiri. Contoh berikut memakai port `27028` dan menyimpan data pengembangan di `tmp/b02-mongo`. Jalankan ini di terminal pertama.

```powershell
New-Item -ItemType Directory -Force tmp/b02-mongo | Out-Null
& 'C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe' --dbpath tmp/b02-mongo --bind_ip 127.0.0.1 --port 27028 --replSet siapeudr_local
```

Pada terminal kedua, inisialisasi replica set sekali saat direktori data baru. Tunggu sampai node menjadi primary sebelum membuat akun. Masukkan kata sandi saat diminta oleh perintah provisioning.

```powershell
$env:SIAPEUDR_MONGO_URI = 'mongodb://127.0.0.1:27028/?replicaSet=siapeudr_local'
$env:SIAPEUDR_DB_NAME = 'siapeudr_demo'
$env:SIAPEUDR_DEMO_MODE = '1'
.\.venv\Scripts\python.exe -c "from pymongo import MongoClient; MongoClient('mongodb://127.0.0.1:27028/?directConnection=true').admin.command('replSetInitiate', {'_id':'siapeudr_local','members':[{'_id':0,'host':'127.0.0.1:27028'}]})"
.\.venv\Scripts\python.exe -m api.sessions --coop DEMO --username manager --role MANAGER
.\.venv\Scripts\python.exe -m uvicorn api.main:create_app --factory --host 127.0.0.1 --port 8000
```

## Kontrak B02

| Rute | Perilaku |
|---|---|
| `POST /v1/session` | Terima `coop_code`, `username`, dan `password`. Kembalikan token Bearer yang berlaku delapan jam. Kirim token melalui header `Authorization`. |
| `GET /v1/me`, `DELETE /v1/session` | Baca identitas sesi atau cabut sesi. `MANAGER` dan `FIELD` dapat memakai keduanya. |
| `POST /v1/imports` | `multipart/form-data` dengan berkas `stock_csv` dan `plots_geojson`, serta `harvest_csv` opsional. Menghasilkan ID batch pratinjau. |
| `POST /v1/imports/{id}/commit` | Pengunggah mengonfirmasi batch. Respons berisi `added_lots`, `existing_lots`, dan `added_kg`. |
| `GET /v1/lots` | Baca daftar lot dengan `offset` dan `limit`. `lot_count`, `total_kg`, dan `by_bucket_kg` merangkum seluruh stok koperasi. |
| `GET /v1/plots/{id}/checks` | Baca geometri, hasil pemeriksaan per layer, dan riwayat panen untuk ID kebun dari daftar lot. |
| `GET /v1/orders`, `POST /v1/orders`, `GET /v1/orders/{id}`, `PATCH /v1/orders/{id}` | Daftar, buat, baca, dan revisi draf pesanan. Revisi parsial memakai `If-Match` dari `ETag` yang diterima saat membaca draf. |

Rute stok, peta, impor, dan pesanan hanya dapat diakses `MANAGER` dalam koperasinya. Kirim `Idempotency-Key` pada pratinjau, konfirmasi, pembuatan pesanan, dan revisi. Ulangi kunci dan permintaan yang sama untuk mencoba kembali operasi. Untuk impor baru, gunakan kunci baru.

Impor B02 memakai raster sintetis dan berjalan ketika `SIAPEUDR_DEMO_MODE=1`. Setiap berkas dibatasi 1 MB dan setiap daftar dibatasi 1.000 baris atau fitur. Poligon ditautkan melalui `plot_code`, lalu B01 menghitung ulang status peta. `ready_day` dihitung dari 29 Desember 2026. Umur stok adalah jumlah hari antara panen dan tanggal stok siap. Pengelompokan stok mendahulukan teralokasi, lalu ditahan, kurang bukti, dan siap.

Untuk menguji lewat Swagger UI, masuk melalui `/v1/session`, lalu pakai **Authorize**. Unggah `data/stok-demo.csv`, `data/kebun-demo.geojson`, dan bila diperlukan `data/riwayat-panen.csv`. Konfirmasi batch dan baca `/v1/lots`. Ulangi dengan kunci baru. Impor kedua mencatat 100 lot yang sudah ada, sementara ringkasan tetap 100 lot dan 14.000 kg.

Untuk mengulang kegagalan validasi, ubah lintang salah satu baris pada salinan CSV menjadi `96`. Pratinjau mengembalikan `422` dengan berkas dan nomor baris. Mengimpor ulang kode lot dengan berat berbeda mengembalikan `409` saat konfirmasi dan seluruh batch dibatalkan. Kedua contoh dicakup oleh tes integrasi.

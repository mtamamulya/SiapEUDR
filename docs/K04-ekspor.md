# SiapEUDR · K04 · Ekspor alokasi

Panduan integrasi untuk Riki dan ketua tim berdasarkan PRD v1.3. Modul Python di `export/` menghasilkan dua berkas di memori. Modul tidak mengubah stok, memutuskan persetujuan, atau mengirim berkas ke pihak lain.

## Menjalankan contoh

Ekstrak arsip ke folder tersendiri. Jalankan perintah berikut dari folder yang berisi `export/`, `planner/`, dan `qa/`. Lingkungan uji menggunakan Python 3.12.14, ReportLab 4.4.9, pypdf 6.21.4, Shapely 2.2.0 dan Pillow 13.0.0.

```powershell
python -m pip install -r requirements.txt
python -m qa.demo_k04
python -m unittest discover -s qa -p "test_k*.py" -v
python -m qa.validasi_k04
```

`qa.demo_k04` membaca hasil K03 tersimpan, mengambil rencana INCLUSIVE lima hari, lalu memadankan lot dengan stok, petani dan geometri. Kode transaksi, waktu audit dan keputusan G2 dibuat khusus untuk simulasi. Skenario empat hari dan lima hari masing-masing memakai kondisi awal yang terpisah.

Hasil ada di `output/SiapEUDR-K04/`. Halaman pertama PDF merangkum pesanan dan sebaran kebun. Halaman 2–4 menunjukkan lot, kebun, tanggal panen, kesiapan, bukti dan berat. Halaman 5 berisi riwayat keputusan sampai G2. Kotak pada peta mengikuti poligon sintetis dari data tim. `pratinjau.png` adalah tangkapan halaman pertama yang disertakan sebagai contoh, di luar dua berkas pembeli.

## Memanggil modul

```python
from export import build_package
from qa.demo_k04 import demo_inputs

# Contoh lokal. Di API, baca ketiga argumen dari satu snapshot server setelah G2.
allocation, plots, audit = demo_inputs(days=5, strategy="INCLUSIVE")
preview = build_package(allocation, plots, audit)
assert preview["status"] == "PREVIEW"
pdf_bytes = preview["files"]["ringkasan.pdf"]
geojson_bytes = preview["files"]["kebun.geojson"]
manifest = preview["manifest"]
```

Salin hanya folder `export/` beserta dependensinya untuk generator di backend. Modul tidak membutuhkan planner atau data acuan QA saat dipakai melalui API. Arsip pengembang menyertakan data uji internal, termasuk harga sintetis. Jangan kirim arsip pengembang ke pembeli.

### Kontrak snapshot server

| Objek | Nilai yang perlu disiapkan |
|---|---|
| Alokasi | `status=ACTIVE`, `simulation=true`, `order_id`, `allocation_id`, `approval_id` G2, `order_code`, `allocation_code`, `order_version`, `allocation_version`, `revision`. Alokasi yang sudah dilepas ditolak. |
| Pesanan dalam alokasi | `buyer_alias`, `country`, `origin="Aceh Tengah, Aceh"`, `commodity=ARABIKA`, `grade` A atau B, `target_kg`, `start_on`, `due_on`. Gunakan tanggal YYYY-MM-DD dan kg bulat positif. |
| Setiap entri `items` | `lot_id`, `lot_code`, `plot_code`, `farmer_code`, `kg`, `grade`, `commodity`, `harvest_date`, `ready_on`. Kode publik berupa alias tanpa identitas atau kontak. |
| Pemeriksaan per lot | `active_allocation_id` sesuai, `lot_version` saat alokasi sama dengan `current_version` saat ekspor, `eligible=true`, `evidence_state=COMPLETE`, `geo_status=CLEAR`, `risk_flag=CLEAR`. Kosongkan `reserved_ref` dan `hold_reason` jika tidak ada reservasi lain atau penahanan. Gunakan versi yang disimpan setelah transaksi G2 bila transaksi menaikkan versi stok. |
| `plots` | GeoJSON FeatureCollection WGS84. Setiap Feature memiliki `properties.plot_code`, `properties.synthetic=true` dan Polygon tertutup, koordinat dalam urutan bujur lalu lintang. Boleh memasukkan seluruh koleksi. Hanya kebun terpilih yang diekspor. |
| `audit` | Daftar kejadian berisi `at` ISO 8601 dengan zona waktu, `role`, `action`, `order_id`, `order_version`. Keputusan terakhir yang relevan harus `G2_APPROVED` oleh MANAGER dengan `approval_id`, `allocation_id` dan `allocation_version` yang sama. |

Server harus memetakan kejadian ke kode yang didukung dalam `export/model.py`. Waktu ditampilkan dalam WIB. Teks alasan merupakan ringkasan standar per jenis tindakan. Catatan bebas, nama, kontak, harga dan berkas bukti mentah tidak disalin. Format kode publik menggunakan huruf kapital, angka, tanda hubung atau garis bawah, dimulai dengan huruf. Pakai kode pendek seperti L001 agar muat di tabel.

### Integrasi pratinjau dan unduhan

1. Setelah G2, panggil generator dengan versi yang sudah dikunci. Bila validasi, serialisasi atau pemeriksaan ulang gagal, batalkan penyimpanan paket. Jangan tampilkan satu berkas saja.
2. Simpan kedua berkas secara privat bersama manifest dan referensi revisi sumber. Manifest memuat identitas, tanggal, jumlah, revisi, panjang berkas dan SHA-256. `GET /v1/orders/{o}/package` hanya boleh memberi pratinjau terbatas sebelum G3. Jangan mengembalikan objek Python mentah ke klien.
3. Saat memproses G3, periksa peran MANAGER, koperasi, pesanan, alokasi, bukti, geometri serta versi layer terbaru dalam transaksi backend. Kaitkan persetujuan dengan inventaris berkas yang benar-benar ditinjau. Jika ada perubahan, batalkan izin lama dan minta pemeriksaan ulang. Penolakan G3 tetap mempertahankan alokasi.
4. Setelah G3 sah, simpan paket sebagai `PUBLISHED` satu kali dengan kunci idempotensi. Ambil byte yang sudah disimpan saat pengguna mengulang unduhan. Jangan membuat ulang berkas yang sudah diterbitkan.

`files_for_download(package, approval, current)` adalah pemeriksaan tambahan setelah otorisasi sesi oleh backend. Masukan harus berasal dari server. Isi `approval` dengan `gate=G3`, `role=MANAGER`, `status=APPLIED` serta salinan `files` dari manifest saat G3 disetujui. Isi `current` dengan `active=true` dan `checks_current=true` hanya setelah pemeriksaan ulang berhasil. Kedua objek wajib memuat kode dan versi pesanan, kode dan versi alokasi serta `revision`. Ketidaksesuaian memicu `PermissionError`. Contoh uji tersedia di `qa/test_k04.py`.

## Hasil uji lokal

`qa.validasi_k04` menjalankan ulang K03 dari data awal dan membandingkan hasilnya dengan arsip. Pengujian membaca tabel PDF dan fitur GeoJSON secara terpisah, lalu membandingkan setiap kode lot, kebun, petani dan berat dengan stok terpilih. Rekap tersimpan di `qa/hasil-k04.json`.

| Tenggat | Strategi | Siap | Lot / kebun / petani | PDF dan GeoJSON | Stok pulih teralokasi |
|---|---|---|---:|---:|---:|
| 5 hari | INCLUSIVE | 2 Jan 2027 | 89 / 89 / 89 | 10.000 kg | 1.500 kg |
| 5 hari | FAST | 30 Des 2026 | 88 / 88 / 88 | 10.000 kg | 1.800 kg |
| 5 hari | BALANCED | 31 Des 2026 | 88 / 88 / 88 | 10.000 kg | 1.800 kg |
| 4 hari | BALANCED dan INCLUSIVE | 31 Des 2026 | 88 / 88 / 88 | 10.000 kg | 1.800 kg |
| 4 hari | FAST | 30 Des 2026 | 88 / 88 / 88 | 10.000 kg | 1.800 kg |

Stok siap naik dari 8.500 ke 10.300 kg setelah peninjauan bukti simulasi. Pada contoh INCLUSIVE lima hari, 1.500 kg milik lima petani yang buktinya dilengkapi masuk ke alokasi. Lot L087 seberat 300 kg tetap di luar pesanan. Angka ini hanya menggambarkan data sintetis.

Uji T07 mencakup dua lot pada satu kebun. T09, T12 dan T20 menguji pembatasan lokal, hasil berulang serta penolakan data usang. Ulangi pemeriksaan lewat API dan penyimpanan privat saat layanan tersedia. Belum ada pengukuran waktu pengguna atau penerbitan oleh pengurus nyata. Paket simulasi tidak membuktikan kepatuhan EUDR.

## Contoh tambahan setelah revisi

Jalankan `python -m qa.demo_revisi`. Contoh kedua berada di `output/SiapEUDR-Revisi/`. Kode pesanan tetap, versi pesanan naik menjadi 2 dan revisi paket dimulai dari 1 karena belum ada G2 pada usulan awal. Histori memuat peninjauan lokasi dan persetujuan tenggat baru. Untuk penggantian stok, kirim `replacement=true` dan bukti `physically_separate=true` per lot. Jangan sertakan ringkasan biaya internal dari perubahan.json saat menyerahkan dua berkas pembeli. Ikuti [alur revisi](penguatan.md).

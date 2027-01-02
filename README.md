# SiapEUDR

SiapEUDR membantu pengurus koperasi kopi Arabika Gayo menyusun pesanan dari lot yang asalnya dapat ditelusuri. Skenario demo memakai 100 lot sintetis. Dari 14 ton stok, hanya 8,5 ton yang siap dipertimbangkan saat pesanan 10 ton masuk.

**[Coba demo daring](https://siapeudr.onrender.com)**. Tekan **Coba demo**, tanpa daftar. Server gratis tidur saat sepi, jadi kunjungan pertama bisa menunggu sekitar satu menit.

| Layanan | Dipakai untuk |
|---|---|
| Render | Menjalankan web dan API versi daring dalam satu server |
| Supabase (PostgreSQL) | Akun pengurus, sesi masuk, dan progres pesanan tiap akun di versi daring |
| Gemini | Memilih alat dan menyusun rencana tindak lanjut, serta membaca instruksi dan balasan petani |

Saat Gemini dipilih, konfirmasi pesanan dan penolakan G1 dijalankan oleh [agen](agent/pilot.py). Gemini memilih satu alat per langkah: membaca stok, memeriksa dokumen, memeriksa peta, mengusulkan kontak atau kunjungan, atau meminta arahan. Kode memeriksa urutan, daftar petani, kelayakan, dan jumlah kg. Agen tidak memiliki alat untuk menyetujui G1, G2, atau G3. Tanpa Gemini, alur yang sama berjalan dengan aturan lokal.

**Status integrasi.** Antarmuka [Gayo](web/README.md) memakai alur C02. [Lab sintetis](api/README.md) menyambungkan B01, A01–A05, K03, K04 dan klien web melalui FastAPI lokal. Pengurus dapat melihat jejak agen dari web. Keputusan dan penerbitan hanya diuji dalam skenario terisolasi. Hasil ini tidak menyatakan kepatuhan EUDR.

| Mode | Sumber | Batas |
|---|---|---|
| Versi daring | [FastAPI dan LangGraph](docs/demo-daring.md), SQLite sementara per pengunjung, Supabase untuk akun | Data sintetis. Demo tanpa akun hilang setelah dua jam tidak dipakai. |
| Demo Gayo | Data sintetis dalam memori tab | Simulasi G1 dan tinjauan bukti. Muat ulang untuk menghapus perubahan. |
| Lab | FastAPI di loopback, LangGraph, SQLite sementara, raster sintetis | Web hanya membaca. Uji tulis dijalankan oleh QA terpisah. |
| API tim | [FastAPI B02/B03](api/B03.md), MongoDB dan sesi Bearer | Belum dipindahkan ke Supabase dan belum dipasang daring. Tanpa data pengganti jika koneksi gagal. Kontrak penuh dan otorisasi produksi masih perlu diverifikasi. |

## Penguatan v1.3

[Alur demo dan uji kendali](docs/penguatan.md) · [Perubahan lot](output/SiapEUDR-Revisi/perubahan.json) · [PDF empat hari](output/SiapEUDR-Revisi/ringkasan.pdf) · [GeoJSON](output/SiapEUDR-Revisi/kebun.geojson)

Saat pengurus meminta satu hari cadangan, pilihan awal 89 petani gugur. Dari 10.300 kg, sebanyak 10.150 kg masih sesuai tenggat. Pilihan baru memenuhi 10.000 kg dari 88 petani dengan biaya Rp847 juta. Jalankan `python -m qa.demo_revisi` untuk mengulang dari data awal tanpa mengubahnya. Ini simulasi lokal, termasuk penolakan kontak, tinjauan lokasi dan G2.

## Mulai sesuai peran

| PIC | Lokasi kerja | Tugas pertama | Acuan |
|---|---|---|---|
| Angga | [agent/](agent/) | A01. Uji R01–R06 dan satu parafrasa baru. Rekam alat yang dipilih model. | [PRD agen](docs/prd/PRD-Angga.md) |
| Riki | [api/](api/), [domain/](domain/), [geo/](geo/) | B01–B02. Periksa enam kebun kontrol dan tetapkan kontrak API untuk tim. | [PRD backend](docs/prd/PRD-Riki.md) |
| Fira | [web/](web/) | C01. Petakan alur pengurus dan petugas, termasuk saat izin ditolak. | [PRD web](docs/prd/PRD-Fira.md) |
| Ketua | [data/](data/), [planner/](planner/), [export/](export/), [qa/](qa/) | Cocokkan data dan kontrak dengan Riki, lalu pimpin uji rilis bersama. | [PRD ketua](docs/prd/PRD-Ketua-Tim.md) |

**[Panduan fork, pull request, dan agenda integrasi](CONTRIBUTING.md)** · [Contoh data API](contoh-integrasi.json) · [24 skenario penerimaan](qa/templates/uji-penerimaan.csv)

## Kemampuan dan kendali pengurus

1. **K03** memilih lot utuh untuk berat, anggaran, mutu dan tenggat yang ditentukan. FAST mendahulukan waktu, BALANCED menyisakan satu hari dan mengutamakan biaya, INCLUSIVE mengutamakan jumlah petani unik.
2. **K04** membentuk pratinjau untuk alokasi terkonfirmasi. Ringkasan PDF dan peta GeoJSON diperiksa ulang per lot. Satu kebun dapat memasok beberapa lot.
3. **K05** memeriksa jejak hasil perhitungan, penolakan data usang, konsistensi dua dokumen, serta menyiapkan pengukuran manfaat.

Dalam rancangan aplikasi, pengurus menyetujui tindak lanjut (G1), menetapkan lot (G2), dan memberi izin penerbitan (G3) secara terpisah. Demo lokal menyimulasikan keputusan. Server tim harus memeriksa peran, versi dan transaksi.

## Teknologi dan prasyarat

Gunakan Python 3.12 dan Git. Dependensi demo tersedia di [requirements.txt](requirements.txt). Modul planner memakai pustaka standar. Ekspor menggunakan Shapely, ReportLab dan pypdf. Pillow digunakan untuk pemeriksaan data uji. Gunakan Node.js 24 untuk klien dan pengujian HTTP lintas proses. Pengujian di sini memakai SQLite lokal. Supabase, MongoDB (khusus API tim), dan Gemini memerlukan akses terpisah.

### Konfigurasi

Pengujian planner dan ekspor tersedia terpisah. Jalankan QA lengkap dengan paket Python di requirements.txt dan Node 24. Tes raster referensi serta transaksi MongoDB memerlukan sumber tambahan. Untuk menjalankan API dan tes impor dengan replica set MongoDB lokal, ikuti [panduan B02](api/README.md). Nama variabel konfigurasi tersedia di [.env.example](.env.example). Versi daring memakai `SUPABASE_DB_URL`. Langkah pengisiannya ada di [panduan demo daring](docs/demo-daring.md).

### Menjalankan dari salinan baru

```sh
git clone https://github.com/mtamamulya/SiapEUDR.git
cd SiapEUDR
python -m venv .venv
```

Aktifkan lingkungan virtual dengan `.\.venv\Scripts\Activate.ps1` di PowerShell atau `source .venv/bin/activate` di Linux dan macOS. Gunakan `python3.12` jika perintah Python di sistem berbeda.

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s agent -v
python -m unittest discover -s qa -v
python -m qa.lab_walkthrough
python -m qa.demo_k04
python -m qa.demo_revisi
python -m qa.k05
```

### Contoh penggunaan

```python
import json
from pathlib import Path
from planner import plan_lots

snapshot = json.loads(Path("qa/contoh-snapshot-k03.json").read_text(encoding="utf-8"))
hasil = plan_lots(**snapshot)
for opsi in hasil["plans"]:
    print(opsi["strategies"], opsi["kg"], opsi["farmer_count"], opsi["ready_on"])
```

Enam bukti diterima dalam simulasi ini. Dari 10.300 kg yang tersedia, INCLUSIVE lima hari memilih 10.000 kg dari 89 petani. Bandingkan dengan keluaran empat hari di atas. Lihat [panduan K03](docs/K03-planner.md) dan [kontrak K04](docs/K04-ekspor.md).

[Contoh PDF simulasi](output/SiapEUDR-K04/ringkasan.pdf) · [GeoJSON](output/SiapEUDR-K04/kebun.geojson) · [Manifest](output/SiapEUDR-K04/manifest.json)

## Akses demo

Buka [siapeudr.onrender.com](https://siapeudr.onrender.com) lalu tekan **Coba demo**. Tidak perlu akun. Untuk memakai nama koperasi sendiri dan melanjutkan dari perangkat lain, buat akun di halaman Masuk. Cara memasangnya ada di [panduan demo daring](docs/demo-daring.md).

API tim belum memiliki akun uji bersama. Riki akan menambahkan petunjuk akses akun uji yang terisolasi setelah rilis. Jangan memasukkan kredensial produksi ke repo, tangkapan layar, log uji atau pull request.

## Lisensi dan atribusi

Tim belum menetapkan lisensi untuk kode proyek. Pustaka pihak ketiga mengikuti lisensi masing-masing. Data kebun, petani, pesanan dan raster adalah simulasi. ChatGPT dan Codex membantu pengembangan ide, pembuatan data dan kode modul pemilihan lot serta ekspor, integrasi lab, penyelarasan Gayo, pengujian dan dokumentasi. Catat kontribusi tiap anggota dan penggunaan alat dalam peninjauan tim.

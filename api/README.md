# API • Riki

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
- `qa.lab_walkthrough` menulis `tmp/lab/alur.json`, `openapi-lab.json` dan `rute-tertunda.json`. Daftar rute mengukur keberadaan operasi pada skema uji. Daftar ini tidak menguji server anggota lain.
- Profil berupa aktor tetap untuk pengujian. Penyimpanan memakai SQLite sementara. Balasan Gemini dalam QA memakai respons tiruan, termasuk kegagalan 503. Tidak ada pengiriman pesan, pembuatan akun, unggahan nyata atau penerbitan eksternal.

### Sebelum menggunakan layanan tim

Jangan menjalankan server lab sebagai layanan publik. Minta kontrak sesi, ruang koperasi, bentuk respons, penyimpanan privat, idempotensi dan konflik dari pemilik backend. Pengujian akses nyata tetap diperlukan termasuk pembatasan tugas ke petugas yang ditunjuk.

Ikuti [B02–B05](../docs/prd/PRD-Riki.md). Publikasikan kontrak OpenAPI untuk rute `/v1` dan cocokkan dengan [contoh integrasi](../contoh-integrasi.json). Prioritaskan sesi, pembacaan stok dan pesanan agar Angga dan Fira dapat menguji integrasi.

Jalankan layanan dari root agar `planner` dan `export` bisa diimpor. Kredensial dan otorisasi tetap di server.

Lihat [alur penguatan v1.3](../docs/penguatan.md) untuk prioritas bukti, izin, revisi tenggat dan kriteria uji bersama.

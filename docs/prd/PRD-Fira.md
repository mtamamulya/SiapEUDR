# SiapEUDR | PRD v1.3 untuk Fira

## Perubahan untuk demo satu pesanan

Utamakan kekurangan stok, tenggat aktif, dan satu keputusan yang sedang menunggu. Sediakan halaman respons petani untuk satu kasus dengan keadaan tautan kedaluwarsa. Perlihatkan alasan titik lama perlu ditinjau, perubahan lot, biaya, tanggal serta jumlah petani. Petakan sumber, tahun dan cakupan data. Poster memakai satu pesanan dengan QR yang dapat diakses tanpa login.

Ikuti [alur revisi, pembagian tugas dan uji kendali](../penguatan.md). Contoh utama dimulai dengan 8.500 kg siap, lalu 9.500 kg dan 10.300 kg setelah tinjauan. Saat diminta satu hari cadangan, ubah batas menjadi empat hari sebelum G2. Kandidat yang masih tepat waktu berjumlah 10.150 kg. Pratinjau akhir berisi 10.000 kg dari 88 petani senilai Rp847 juta. Usulan lama 89 petani gugur. Semua angka berasal dari data sintetis.

## Frontend & UI/UX Designer

Merancang seluruh pengalaman pengguna dan membangun aplikasi web yang membuat alasan tindakan agen, status stok, dan akibat setiap persetujuan mudah dipahami.

### Prompt pembuka untuk AI

> Saya Fira. Peran saya di SiapEUDR adalah Frontend & UI/UX Designer. Baca PRD ini dan periksa repositori jika tersedia. Batasi pekerjaan pada modul saya. Mulai dari tugas pertama yang belum selesai. Bantu saya menelaah rancangan, menyusun kasus uji, mendokumentasikan, menelusuri galat, dan merapikan kode tim. Jelaskan keputusan yang harus saya ambil. Jika modul rekan belum siap, gunakan contoh data terisolasi. Laporkan berkas yang berubah, cara menguji, hasil aktual, dan kendala. Jangan mengaku sudah menjalankan pengujian jika belum. Jika hanya ada dokumen, mulai dengan rencana modul dan contoh input-output.
>
> Mulai dengan menelusuri satu pesanan dari dasbor ke persetujuan. Siapkan daftar layar, kondisi kosong, memuat, dan gagal. Uji penolakan G1 serta konflik 409 menggunakan data lokal yang terpisah dari mode rilis.

### Batas pekerjaan saya

web/, komponen UI, peta, klien API, pengujian antarmuka, poster, dan deployment web. Jangan memindahkan perhitungan lot, keputusan spasial, token model, atau eksekusi izin ke browser.

### Bahan yang dipakai

Next.js, Tailwind CSS, Leaflet. Gunakan contoh di PRD ini serta data/kebun-demo.geojson bila diperlukan. Minta URL uji dan kontrak OpenAPI kepada Riki. Jangan taruh kunci Gemini atau koneksi MongoDB di web.

### Urutan pekerjaan

| ID | Target | Pekerjaan | Bukti selesai |
|---|---|---|---|
| C01 | 30 Des | Petakan peran, navigasi, dan keputusan pengurus. | Tim menyepakati urutan demo. |
| C02 | 31 Des | Siapkan dasbor, peta, impor, serta formulir pesanan. | Stok dan validasi satuan dapat dibaca. |
| C03 | 1 Jan | Bangun jejak agen, tugas, balasan, unggah dan G1. | Juri dapat mengetik jawaban sendiri. |
| C04 | 2 Jan | Tampilkan opsi, perubahan, G2, G3 dan unduhan. | Izin lama dinonaktifkan saat konflik. |
| C05 | 3–5 Jan | Uji web, rilis, selesaikan poster dan QR. | Uji ponsel, desktop, dan peran lulus. |

**Catatan tim.** Jadwal mengikuti WIB, 30 Desember 2026 sampai 6 Januari 2027. Folder adalah usulan bila repositori belum memiliki struktur. Ikuti struktur yang sudah ada bila tersedia. Jangan menimpa perubahan anggota lain.


---

## Layar dan perjalanan pengurus

### C01–C02 · Navigasi dan struktur informasi

Utamakan desktop untuk pekerjaan koperasi dan ponsel untuk pembaruan tugas lapangan. Menu utama berisi Ringkasan, Stok dan kebun, Pesanan, serta Tugas. Tampilkan identitas pengguna, peran, dan tanda Data simulasi pada ruang demo.

| Layar | Informasi dan tindakan utama |
|---|---|
| Ringkasan | Total 14.000 kg. Empat kelompok stok dengan jumlah dan tautan filter. Tampilkan tugas menunggu dan pesanan aktif. |
| Stok dan kebun | Unggah CSV serta GeoJSON. Tinjau kesalahan per baris, lalu konfirmasi batch valid. Pilih baris untuk menyorot poligon dan sebaliknya. |
| Detail kebun | Kode, luas surat, luas poligon, sumber, tahun, cakupan peta, sinyal tutupan dan kehilangan, serta alasan tahan. Tetap sediakan tabel saat peta gagal. |
| Buat pesanan | Terima teks atau formulir. Perlihatkan hasil konversi kg dan rupiah. Minta kolom yang kurang. Jalankan setelah konfirmasi. |
| Detail pesanan | Tab Pemeriksaan, Pilihan, Paket, Riwayat. Tunjukkan versi, status, dan satu tindakan lanjutan yang jelas. |
| Tugas petugas | Batasi pada tugas sendiri. Sediakan balasan bebas, pin opsional, unggah bukti, dan status tinjauan. |

### C03 · Cara menampilkan agen

Tampilkan urutan tindakan dari event server berupa waktu, nama fungsi, ringkasan hasil, dan alasan jeda. Perlihatkan saat agen meminta persetujuan. Jangan tampilkan penalaran privat, data mentah sensitif, atau animasi palsu yang berpura-pura menjalankan fungsi.

> Skenario yang perlu bisa diketik juri
>
> Setelah pengurus menyetujui tugas lapangan, masukkan “Titik kemarin tempat jemur, kebun saya di seberang sungai.” Tampilkan alasan peninjauan pin lama tanpa mengubah poligon. Tampilkan draf klarifikasi yang dikembalikan server. Status bukti tetap menunggu sampai pengurus meninjaunya.

---

## Interaksi dan integrasi web

### C03–C04 · Tiga persetujuan

| Panel | Isi sebelum pengguna mengambil keputusan |
|---|---|
| G1 • Tindak lanjut | Tampilkan penerima, jenis bukti, tenggat, volume potensial, dan mode simulasi. Jika kontak ditolak, tampilkan opsi petugas dengan izin baru. |
| G2 • Tetapkan lot | Bandingkan hingga tiga opsi menurut kg, biaya, petani dan tanggal siap. Tampilkan lot yang masuk atau keluar, versi, dan akibat mengunci stok. |
| G3 • Terbitkan | Pratinjau PDF dan GeoJSON, jumlah kg, penerima, dan revisi. Pisahkan penerbitan dari G2. Unduhan final aktif setelah server menyatakan PUBLISHED. |

**Status revisi.** Untuk tenggat empat hari, beri tanda hasil sebelumnya sudah usang. Jika server menggabungkan BALANCED dan INCLUSIVE, tampilkan satu pilihan dengan dua label. Jika masih kurang 500 kg, tawarkan tindak lanjut atau revisi dan nonaktifkan G2.

### Kondisi aplikasi yang wajib tersedia

- Saat aktif, ambil event baru setiap dua detik melalui after_seq. Hentikan saat menunggu manusia. Muat versi terbaru sesudah penolakan, persetujuan, atau pemuatan ulang.
- Untuk 409, tampilkan konflik dan tombol Hitung ulang. Untuk 422, sorot kolom tanpa menghapus isian. Untuk 429 atau 503, tampilkan tahap terakhir serta opsi lanjutkan. Jangan ulang tindakan tulis secara otomatis tanpa kunci yang sama.
- Sediakan label selain warna, fokus keyboard, tombol yang jelas saat sibuk, dan alternatif daftar di luar peta. Cek lebar 360 serta 1.280 piksel. Pisahkan contoh lokal dari koneksi API nyata.

### C05 · Materi pengumpulan

Siapkan poster vertikal 1080 × 1350 piksel, JPG atau PNG maksimal 5 MB. Masukkan nama tim, judul karya, fitur atau arsitektur, tampilan aplikasi, serta QR yang dapat dibuka tanpa login. Verifikasi hasil dari ponsel lain. Siapkan urutan layar untuk video tanpa potongan.

---

## Kontrak integrasi tim

Next.js dan Leaflet mengakses FastAPI di /v1. Backend menggunakan MongoDB dengan dukungan transaksi. LangGraph dan Gemini memilih fungsi. Ketua menyediakan perhitungan dan ekspor. Riki menjaga otorisasi dan transaksi untuk seluruh tindakan. Gunakan nama kontrak yang sama antarmodul.

### Contoh body POST /v1/orders

```json
{
  "buyer_alias": "DE-01", "country": "DE",
  "commodity": "ARABIKA", "grade": "A",
  "target_kg": 10000, "budget_idr": 900000000,
  "start_on": "2026-12-29", "due_on": "2027-01-02",
  "priority": "INCLUSIVE"
}
```

| Rute setelah /v1 | Fungsi yang dipakai bersama |
|---|---|
| GET /me, GET /lots | Baca peran, data koperasi dan stok. GET /plots/{id}/checks memberikan hasil spasial. |
| POST /imports | CSV dan GeoJSON. Konfirmasi lewat POST /imports/{id}/commit. |
| GET atau POST /orders | Daftar atau buat draf. GET atau PATCH /orders/{o} membaca atau merevisi syarat. |
| POST /orders/{o}/runs | Jalankan atau lanjutkan. GET /orders/{o}/events?after_seq=0 memuat langkah terbaru. |
| GET /tasks | POST /tasks/{item_id}/replies untuk balasan dan /tasks/{item_id}/evidence untuk berkas. |
| POST /evidence/{id}/review | ACCEPT atau REJECT dan alasan. Unggahan saja tidak membuat bukti sah. |
| GET /orders/{o}/plans | Bandingkan rencana. GET /orders/{o}/package untuk pratinjau atau hasil terbit. |
| POST /approvals/{id}/decision | decision = APPROVE atau REJECT, order_version, subject_id, revision, reason. |
| POST /allocations/{id}/release | Lepas secara eksplisit sebelum penerbitan jika perlu mengganti susunan. |

**Konvensi.** Gunakan Idempotency-Key untuk aksi tulis dan If-Match untuk revisi objek. 409 menunjukkan konflik versi, 422 masukan salah, 429 atau 503 layanan tertunda. Semua keputusan harus diperiksa di server.

**Status.** DRAFT → CHECKING → WAITING_DATA atau READY → ALLOCATED → PUBLISHED. BLOCKED menunggu arahan. Versi yang berubah membuat izin lama tidak berlaku.


---

## Skenario demo dan serah terima

SiapEUDR adalah aplikasi web untuk koperasi Arabika Gayo di Aceh Tengah. Pengurus menyiapkan pesanan ekspor, menelusuri asal kopi, meminta data yang kurang, lalu memilih stok yang dapat dialokasikan. Peta hanya membantu penyaringan. Paket pembeli tidak menjamin kepatuhan EUDR.

### Kasus uji yang sama untuk empat anggota

Gunakan pesanan 10.000 kg dari contoh JSON. Hari pertama simulasi adalah 29 Desember, terlepas dari tanggal aplikasi dibuka. Stok 14.000 kg terdiri dari 8.500 siap, 1.800 kurang bukti, 1.700 ditahan, dan 2.000 teralokasi. Setelah berkas L085–L088 diterima, jumlah siap 9.500 kg. Setelah L085–L090 diterima, jumlahnya 10.300 kg.

| Strategi | Hasil acuan dari lot utuh pada tenggat lima hari |
|---|---|
| FAST | 10.000 kg, Rp848.500.000, 88 petani, siap hari ke-2. |
| BALANCED | 10.000 kg, Rp847.000.000, 88 petani, siap hari ke-3. |
| INCLUSIVE | 10.000 kg, Rp850.000.000, 89 petani, siap hari ke-5. |

Jika tenggat menjadi empat hari, INCLUSIVE dan BALANCED berimpit pada 88 petani. Angka merupakan hasil data sintetis, bukan penjualan nyata. Jangan menanam jawaban ini di aplikasi.

### Gerbang keputusan

**G1** menyetujui tindak lanjut simulasi atau tugas petugas. **G2** menetapkan lot setelah stok dicek lagi. **G3** mengizinkan penerbitan paket privat. Hanya MANAGER yang dapat memberi izin. FIELD hanya menangani tugasnya. AI tidak boleh menggantikan keputusan pengurus.

### Yang harus disepakati dengan rekan

Minta contoh respons sukses, 409 dan 422 dari Riki. Sepakati event jeda dan lanjut dengan Angga. Cocokkan biaya, petani unik dan volume dengan ketua. Laporkan perbedaan kontrak tanpa mengubah backend.

### Batas penggunaan AI dan pengumpulan

Panduan Tech League hlm. 20 memperbolehkan AI sebagai alat bantu untuk brainstorming, dokumentasi, debugging, dan refactoring. Tim mengerjakan dan memahami implementasi inti serta mendeklarasikan penggunaan AI. Pakai data sintetis. Jangan bagikan kredensial.
**Jadwal tim.** Bekukan fitur internal 4 Januari, rekam demo 90–180 detik pada 5 Januari, dan targetkan unggah 6 Januari 2027 pukul 18.00 WIB. Batas resmi pukul 23.59 WIB.


---

## Pengujian dan hasil akhir

### Daftar uji Fira

Jalankan setiap skenario dari kondisi awal yang bersih. Isi hasil aktual dan bukti di qa/uji-penerimaan.csv. Bila fungsi rekan belum tersedia, beri tanda uji lokal dan ulangi setelah integrasi.

| ID | Skenario | Hasil yang harus bisa diperiksa |
|---|---|---|
| T02 | Hapus anggaran atau ubah satuan ton | Draf menunggu klarifikasi. Konversi 10 ton = 10.000 kg |
| T21 | Buka di ponsel 360 px dan desktop 1280 px | Semua keputusan bisa diakses tanpa bergantung pada warna atau peta. |
| T22 | Tampilkan galat 409 lalu muat ulang | Izin usang tidak aktif, versi terkini muncul dan alokasi tidak diulang. |
| T23 | Uji peran petugas dan tautan respons petani di kasus lain atau sesudah masa berlaku | Hanya kasus sendiri selama berlaku. Tanpa persetujuan, akses paket atau data kasus lain. |

### Kriteria penyerahan

Serahkan halaman terhubung API, bukti uji dua ukuran layar serta dua peran, URL deployment, poster dan QR. Mock lokal harus dinonaktifkan pada alur yang didemonstrasikan sebagai proses nyata.

- Tulis bagian README untuk modul sendiri. Sertakan dependensi, konfigurasi tanpa kredensial, cara menjalankan, contoh berhasil dan cara mengulang kegagalan.
- Uji pada versi bersama. Laporkan kontrak yang belum cocok, pemilik tindak lanjut, dan langkah untuk mereproduksinya.
- Pastikan seluruh anggota dapat menjelaskan kontribusinya. Bukti keberhasilan harus berasal dari aplikasi yang diuji.

### Prompt untuk menutup satu sesi kerja

> Tinjau kemajuan saya terhadap tugas dan ID pengujian di atas. Pisahkan yang benar-benar sudah diuji dari yang masih diasumsikan. Sajikan daftar berkas, hasil uji, kekurangan, dan pesan serah terima singkat untuk rekan terkait. Tandai penggunaan AI yang perlu dicatat tim.

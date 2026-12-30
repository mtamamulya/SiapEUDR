# SiapEUDR | PRD v1.3 untuk Riki

## Perubahan untuk demo satu pesanan

Tanggung jawab server mencakup penyaringan kebun, penghitungan opsi dengan modul K03 dari ketua, dan transaksi tunggal G2. Sertakan waktu berlaku per kasus dan status pemisahan fisik. Batasi tautan balasan ke satu kasus dan tolak tautan kedaluwarsa atau sudah dicabut. Siapkan pengulangan skenario dalam ruang demo terisolasi. Periksa ulang stok, biaya, kuantitas, tenggat dan versi sebelum komit. Catat jumlah alokasi ganda dan penerbitan tanpa izin.

Ikuti [alur revisi, pembagian tugas dan uji kendali](../penguatan.md). Contoh utama dimulai dengan 8.500 kg siap, lalu 9.500 kg dan 10.300 kg setelah tinjauan. Saat diminta satu hari cadangan, ubah batas menjadi empat hari sebelum G2. Kandidat yang masih tepat waktu berjumlah 10.150 kg. Pratinjau akhir berisi 10.000 kg dari 88 petani senilai Rp847 juta. Usulan lama 89 petani gugur. Semua angka berasal dari data sintetis.

## Backend & Geospatial Engineer

Menyediakan API dan data spasial yang konsisten. Server menjaga agar alokasi, tugas, serta penerbitan tidak pernah terjadi tanpa izin yang tepat.

### Prompt pembuka untuk AI

> Saya Riki. Peran saya di SiapEUDR adalah Backend & Geospatial Engineer. Baca PRD ini dan periksa repositori jika tersedia. Batasi pekerjaan pada modul saya. Mulai dari tugas pertama yang belum selesai. Bantu saya menelaah rancangan, menyusun kasus uji, mendokumentasikan, menelusuri galat, dan merapikan kode tim. Jelaskan keputusan yang harus saya ambil. Jika modul rekan belum siap, gunakan contoh data terisolasi. Laporkan berkas yang berubah, cara menguji, hasil aktual, dan kendala. Jangan mengaku sudah menjalankan pengujian jika belum. Jika hanya ada dokumen, mulai dengan rencana modul dan contoh input-output.
>
> Mulai dari uji P001 dan P091–P095 terhadap dua raster sintetis. Pisahkan hasil per layer, alasan penahanan, dan kondisi tanpa cakupan. Lanjutkan ke kontrak API untuk Fira dan Angga.

### Batas pekerjaan saya

api/, domain/, geo/, penyimpanan privat dan deployment backend. Integrasikan fungsi ketua untuk pemilihan lot dan ekspor, serta modul agen Angga. Fira memakai kontrak API untuk web.

### Bahan yang dipakai

data/stok-demo.csv, kebun-demo.geojson, riwayat-panen.csv dan dua berkas .tif di data/. Gunakan Python FastAPI, MongoDB replica set, Shapely, GeoPandas, dan rasterio.

### Urutan pekerjaan

| ID | Target | Pekerjaan | Bukti selesai |
|---|---|---|---|
| B01 | 30 Des | Periksa poligon dan dua raster. Uji sumber asli secara terpisah. | Enam kontrol dan batas cakupan jelas. |
| B02 | 31 Des | Buat skema, sesi, impor, peta, stok, dan kontrak FastAPI. | CSV duplikat tidak menambah volume. |
| B03 | 1 Jan | Hubungkan tugas, bukti, agen, serta perencana milik ketua. | Bukti baru menunggu tinjauan. |
| B04 | 2 Jan | Uji G1–G3, konflik, pelepasan dan akses paket. | Dua pesanan tidak dapat memakai lot yang sama. |
| B05 | 3–5 Jan | Uji akses dan rilis API. Tulis panduan konfigurasi. | Akun demo terisolasi dan bisa diuji. |

**Catatan tim.** Jadwal mengikuti WIB, 30 Desember 2026 sampai 6 Januari 2027. Folder adalah usulan bila repositori belum memiliki struktur. Ikuti struktur yang sudah ada bila tersedia. Jangan menimpa perubahan anggota lain.


---

## Stok, kebun, dan pemeriksaan peta

### B01 · Penyaringan spasial

Impor Polygon GeoJSON WGS84 dengan urutan bujur lalu lintang. Tolak geometri kosong, terbuka, atau berpotongan sendiri. Titik pada CSV hanya penanda. Gunakan Shapely dan GeoPandas untuk validasi serta proyeksi metrik. Untuk contoh dekat Takengon gunakan EPSG:32647 dan konversi m² ke hektare.
Baca kedua GeoTIFF sintetis dengan rasterio. Keduanya 400 × 400 piksel dalam EPSG:4326. Nilai 255 berarti tanpa data. Tutupan berkode 1 dan tahun kehilangan berkode 20, 22, 23 untuk 2020, 2022, 2023. Hanya tahun setelah 2020 dihitung sebagai sinyal kehilangan. Pisahkan luas tutupan, kehilangan, dan irisannya.

| Kebun | Kontrol yang harus terlihat |
|---|---|
| P001 | Kehilangan pada tahun 2020 saja. Tidak ada sinyal setelah batas tahun. |
| P091 dan P092 | P091 memuat tutupan. P092 juga memuat kehilangan dan area irisan. |
| P093 dan P094 | P093 kehilangan setelah 2020. P094 tanpa cakupan valid, sehingga UNKNOWN. |
| P095 | Luas surat 2,50 ha berbeda dari poligon. Ambang uji internal lebih dari 10% terhadap surat. |

Tahan REVIEW atau UNKNOWN. CLEAR berarti tidak ada sinyal pada data yang tersedia. Jangan mengubah status hukum kebun dari peta. Uji JRC dan Hansen asli secara terpisah memakai metadata masing-masing. Jangan melabeli raster simulasi sebagai hasil lapangan.

### B02 · Impor dan pengelompokan

CSV UTF-8, maksimal 1 MB dan 1.000 baris. Gabungkan lewat plot_code. Periksa tipe, kg positif, harga, umur stok, tanggal, dan kode unik. Tunjukkan galat per baris. Konfirmasi batch valid secara utuh. Hanya mode demo yang boleh menerima penanda bukti sintetis atau alokasi lama LEGACY-01.

> Urutan klasifikasi
>
> Teralokasi lebih dulu, lalu ditahan, kurang bukti, dan terakhir siap data. Satu lot hanya masuk satu kelompok. Hitung ulang pemeriksaan spasial walaupun CSV bertanda CLEAR.

---

## Penyimpanan dan konsistensi

### B02–B03 · Koleksi MongoDB

Gunakan _id ObjectId, coop_id, created_at UTC dan version pada dokumen yang berubah. Kirim ID sebagai string ke web. Batasi akses berdasarkan sesi dan koperasi. Periksa referensi lintas koleksi di server. Pastikan semua koleksi dan indeks tersedia sebelum demo.

| Kelompok | Data dan indeks utama |
|---|---|
| users, farmers, plots, lots | Peran MANAGER atau FIELD. Kode unik per koperasi. Indeks 2dsphere pada plots.geom. Lot menunjuk plot_id, kg, harga, ready_on, physically_separate dan active_allocation_id. Hanya lot yang terkonfirmasi terpisah dapat menggantikan stok. |
| evidence, geo_checks, harvest_history | Revisi bukti per kebun dan jenis. Simpan versi geometri, layer, cakupan, luas, dan alasan pemeriksaan. |
| orders, snapshots, plans | Simpan batas, versi input, items, harga dan pilihan. Pertahankan snapshot awal untuk dampak. |
| task_lists, replies, approvals | Butir tugas, penerima, balasan, masa berlaku dan pencabutan akses kasus, gate, subjek, versi, pelaku, waktu, alasan dan status. |
| allocations, packages | Simpan items per alokasi, versi paket privat, status dan approval_id unik per aksi. |
| runs, tool_events, audit_events, imports, request_keys | Status agen, urutan event, audit, batch, dan deduplikasi per pengguna, rute serta kunci. |

### B04 · Gerbang transaksi

G1 membuat daftar tugas satu kali. G2 memeriksa izin dan seluruh lot di dalam transaksi replica set. Perbarui lot hanya jika versi sesuai dan alokasi kosong. Satu konflik membatalkan semua perubahan, lalu kembalikan 409. Catat persetujuan, alokasi, dan audit secara atomik.
G3 memeriksa bahwa berkas privat lengkap dan versi alokasi, bukti, serta layer belum berubah. Penolakan G3 mempertahankan alokasi. Lepaskan secara eksplisit sebelum mengubah susunan. Simpan paket terbit sebagai versi tetap.
**B05.** Rahasia dan penyimpanan privat berada di backend. Terapkan pemeriksaan akses per objek. Uji kegagalan layanan, dua sesi bersamaan, konfigurasi lingkungan dan pemulihan sebelum deployment.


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

Serahkan kontrak OpenAPI dan respons contoh ke Fira. Sediakan fungsi baca untuk Angga. Panggil plan_lots dan build_package milik ketua. Bagikan nama variabel lingkungan tanpa nilainya dan URL uji yang berfungsi.

### Batas penggunaan AI dan pengumpulan

Panduan Tech League hlm. 20 memperbolehkan AI sebagai alat bantu untuk brainstorming, dokumentasi, debugging, dan refactoring. Tim mengerjakan dan memahami implementasi inti serta mendeklarasikan penggunaan AI. Pakai data sintetis. Jangan bagikan kredensial.
**Jadwal tim.** Bekukan fitur internal 4 Januari, rekam demo 90–180 detik pada 5 Januari, dan targetkan unggah 6 Januari 2027 pukul 18.00 WIB. Batas resmi pukul 23.59 WIB.


---

## Pengujian dan hasil akhir

### Daftar uji Riki

Jalankan setiap skenario dari kondisi awal yang bersih. Isi hasil aktual dan bukti di qa/uji-penerimaan.csv. Bila fungsi rekan belum tersedia, beri tanda uji lokal dan ulangi setelah integrasi.

| ID | Skenario | Hasil yang harus bisa diperiksa |
|---|---|---|
| T01 | Ulangi impor dan pulihkan ruang demo terisolasi | 100 lot dan 14.000 kg. Data sumber dan ruang uji lain tetap. Tidak ada batch parsial. |
| T08 | Dua pengurus menetapkan satu lot yang sama | Satu berhasil. Lainnya menerima 409 tanpa alokasi parsial |
| T11 | Masuk sebagai petugas atau pengguna koperasi lain | Tidak dapat menyetujui, membaca paket, atau mengakses tugas orang lain |
| T15 | Periksa P095 dengan luas surat 2,50 ha | Layanan menampilkan selisih luas dan riwayat panen. Lot ditahan untuk pemeriksaan pengurus |
| T18 | Bandingkan sumber, tahun dan cakupan P091–P093 dengan P001 | P091 tutupan, P092 irisan, P093 kehilangan. P001 tanpa sinyal. Tampilkan alasan penahanan. |
| T19 | Uji P094 tanpa cakupan dan satu poligon rusak | P094 berstatus UNKNOWN dan ditahan. Geometri rusak ditolak dengan alasan. Keduanya tidak dianggap bersih |
| T20 | Ubah versi peta setelah G2 sebelum G3 | Periksa ulang lot. Blokir G3 lama, tandai temuan, dan minta pengurus memutuskan pelepasan bila susunan perlu diganti |

### Kriteria penyerahan

Serahkan API, skema dan indeks MongoDB, pemuat data, hasil enam kebun kontrol, bukti transaksi serentak, serta petunjuk menjalankan dan merilis backend.

- Tulis bagian README untuk modul sendiri. Sertakan dependensi, konfigurasi tanpa kredensial, cara menjalankan, contoh berhasil dan cara mengulang kegagalan.
- Uji pada versi bersama. Laporkan kontrak yang belum cocok, pemilik tindak lanjut, dan langkah untuk mereproduksinya.
- Pastikan seluruh anggota dapat menjelaskan kontribusinya. Bukti keberhasilan harus berasal dari aplikasi yang diuji.

### Prompt untuk menutup satu sesi kerja

> Tinjau kemajuan saya terhadap tugas dan ID pengujian di atas. Pisahkan yang benar-benar sudah diuji dari yang masih diasumsikan. Sajikan daftar berkas, hasil uji, kekurangan, dan pesan serah terima singkat untuk rekan terkait. Tandai penggunaan AI yang perlu dicatat tim.

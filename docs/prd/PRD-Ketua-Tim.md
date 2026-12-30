# SiapEUDR | PRD v1.3 untuk Ketua Tim

## Perubahan untuk demo satu pesanan

Koordinasikan wawancara 2–3 calon pengguna, verifikasi pembeda, serta uji tiga metode pada data yang sebanding. Ketua memelihara fungsi Python dan dataset, Riki bertanggung jawab atas perhitungan server serta penguncian stok. Gunakan hasil perhitungan yang dapat diulang untuk proposal, poster dan rekaman. Pisahkan bukti lokal, uji pengguna dan hasil integrasi.

Ikuti [alur revisi, pembagian tugas dan uji kendali](../penguatan.md). Contoh utama dimulai dengan 8.500 kg siap, lalu 9.500 kg dan 10.300 kg setelah tinjauan. Saat diminta satu hari cadangan, ubah batas menjadi empat hari sebelum G2. Kandidat yang masih tepat waktu berjumlah 10.150 kg. Pratinjau akhir berisi 10.000 kg dari 88 petani senilai Rp847 juta. Usulan lama 89 petani gugur. Semua angka berasal dari data sintetis.

## Project Lead & Data Engineer

Menjaga agar data, rekomendasi lot, dan paket pembeli konsisten dari awal hingga akhir. Memimpin uji manfaat, proposal, dan koordinasi demo.

### Prompt pembuka untuk AI

> Saya Ketua Tim. Peran saya di SiapEUDR adalah Project Lead & Data Engineer. Baca PRD ini dan periksa repositori jika tersedia. Batasi pekerjaan pada modul saya. Mulai dari tugas pertama yang belum selesai. Bantu saya menelaah rancangan, menyusun kasus uji, mendokumentasikan, menelusuri galat, dan merapikan kode tim. Jelaskan keputusan yang harus saya ambil. Jika modul rekan belum siap, gunakan contoh data terisolasi. Laporkan berkas yang berubah, cara menguji, hasil aktual, dan kendala. Jangan mengaku sudah menjalankan pengujian jika belum. Jika hanya ada dokumen, mulai dengan rencana modul dan contoh input-output.
>
> Mulai dengan memeriksa pembagian stok 100 petani dan jelaskan cara membuktikan tiga strategi dari lot utuh tanpa memasukkan hasil acuan ke logika aplikasi.

### Batas pekerjaan saya

data/, qa/, planner/, export/ dan docs/. Ketua tidak mengerjakan desain atau frontend. Riki mengelola akses penyimpanan dan transaksi. Angga memutuskan kapan agen meminta perhitungan.

### Bahan yang dipakai

Semua berkas data/ dan qa/. Gunakan Python untuk pengolahan data dan pemilihan lot. Sediakan fungsi yang dapat dipanggil backend tanpa mengakses UI atau model.

### Urutan pekerjaan

| ID | Target | Pekerjaan | Bukti selesai |
|---|---|---|---|
| K01 | 30 Des | Pimpin keputusan kelayakan dan cek pendaftaran. Kunci kontrak, data, serta PIC. | Keputusan dan asumsi dicatat bersama tim. |
| K02 | 31 Des | Validasi CSV, GeoJSON, panen, serta hasil pembanding. Pisahkan data dan kunci QA. | 100 kode cocok dan total stok 14.000 kg. |
| K03 | 1 Jan | Uji pemilihan lot utuh pada tiga strategi dan dua tenggat. | Riki dapat memanggil fungsi dengan snapshot. |
| K04 | 2 Jan | Siapkan PDF, GeoJSON, dan angka dampak dari alokasi. | Isi pratinjau sama dengan alokasi aktif. |
| K05 | 3–6 Jan | Pimpin QA, proposal, video tim, dan pemeriksaan unggahan. | Catatan hasil nyata dan enam komponen siap. |

**Catatan tim.** Jadwal mengikuti WIB, 30 Desember 2026 sampai 6 Januari 2027. Folder adalah usulan bila repositori belum memiliki struktur. Ikuti struktur yang sudah ada bila tersedia. Jangan menimpa perubahan anggota lain.


---

## Data dan perencanaan lot

### K01–K02 · Kondisi awal yang wajib konsisten

Pasangkan stok-demo.csv dengan kebun-demo.geojson dan riwayat-panen.csv melalui plot_code. Satu baris stok mewakili satu lot fisik. Gunakan kode petani sebagai identitas stabil meski ia mempunyai lebih dari satu lot. Verifikasi tipe numerik, uniknya lot_code, dan tanggal siap.

- L001–L084 berjumlah 8.500 kg siap. L085–L090 masih perlu bukti asal untuk 1.800 kg.
- L091–L095 berjumlah 1.700 kg yang perlu ditahan sesuai pemeriksaan Riki. L096–L100 teralokasi 2.000 kg untuk LEGACY-01.
- Simpan data awal tanpa perubahan. Pisahkan salinan skenario, kunci jawaban, dan hasil aktual. Koordinat dan riwayat adalah simulasi.

### K03 · Batas untuk tiap kombinasi

Gunakan snapshot dari Riki. Keluarkan lot tertahan, versi kedaluwarsa, stok terpakai, mutu berbeda, dan tanggal siap lewat tenggat. Pilih lot utuh. Jumlah kg harus tepat sama dengan target. Hitung biaya sebagai jumlah kg dikalikan harga per kg per lot. Gunakan bilangan bulat dan hitung petani unik.

| Strategi | Urutan prioritas |
|---|---|
| FAST | Hari siap terakhir paling awal, biaya paling rendah, petani terbanyak. |
| BALANCED | Sisakan satu hari penuh, lalu biaya paling rendah, petani terbanyak, dan siap paling awal. |
| INCLUSIVE | Petani terbanyak, biaya paling rendah, lalu siap paling awal. |

Untuk seri, gunakan urutan kode lot yang konsisten. Keluarkan kombinasi yang ditolak dalam revisi berjalan. Gabungkan opsi identik dengan beberapa label. Jika pencarian dibatasi, kembalikan status sebenarnya.

> Pemeriksaan penting
>
> Dari 10.300 kg calon stok, sisihkan kombinasi tepat 300 kg. Gunakan ini sebagai cara memeriksa hasil demo. Perubahan volume atau tenggat harus dihitung ulang dari kandidat terkini.

---

## Batas modul dan berkas pembeli

### Antarmuka Python yang disepakati

**optimize_order(order_id, snapshot_id, excluded_sets)** adalah nama fungsi yang dilihat agen. Riki mengambil data tervalidasi berdasarkan identitas tersebut. Modul ketua menerima isi snapshot melalui fungsi lokal plan_lots(order, lots, excluded_sets).

| Masukan atau keluaran | Isi minimum |
|---|---|
| order | target_kg, budget_idr, commodity, grade, start_on, due_on, priority |
| lots[] | lot_id, lot_code, farmer_id, plot_id, kg, price_idr_kg, ready_on, lot_version, eligible |
| plans[] | strategies, lot_ids, kg, cost_idr, farmer_count, ready_on, solver_status, reasons |
| Jika gagal | Bedakan kekurangan fisik dalam kg, anggaran, lot utuh, tenggat, dan batas waktu komputasi. |

OPTIMAL berarti pencarian tuntas. FEASIBLE berarti ada hasil layak yang belum terbukti terbaik. INFEASIBLE memerlukan pembuktian seluruh opsi gugur. UNKNOWN berarti belum ada kesimpulan. Batasi pencarian demo sekitar tiga detik per strategi dan catat durasi aktual.

### K04 · Paket setelah persetujuan alokasi

build_package(allocation, plots, audit) menghasilkan ringkasan.pdf, kebun.geojson, dan daftar versi berkas. Cantumkan kode pesanan, mutu, volume, lot, status bukti, tanggal, asal, riwayat keputusan tersaring, dan label simulasi. Satu fitur per kebun unik, dengan volume serta daftar lot. Jangan sertakan harga beli, kontak, atau dokumen mentah.
Jika total PDF dan GeoJSON berbeda atau salah satu berkas gagal, jangan tandai paket siap. Riki menyimpan hasil privat dan mengontrol penerbitan setelah G3.

### Pengukuran dampak

Bandingkan A spreadsheet, B aplikasi tanpa agen, dan C aplikasi dengan agen. Semua metode boleh memperbaiki bukti. B dan C memakai peta, aturan stok, serta optimasi identik. Lakukan tiga ulangan bergilir per skenario. Laporkan median waktu aktif dan tunggu, intervensi, kesalahan, alarm palsu, kg lolos, kg pulih, kg dialokasikan, petani unik, biaya dan pemenuhan tenggat. Sertakan selisih C terhadap B meski tidak ada perbaikan.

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

Kirim skema data dan dua contoh hasil ke Angga, Riki, serta Fira. Berikan modul pemilihan lot dan pembuat paket ke Riki untuk dipanggil melalui API. Minta bukti hasil setiap anggota sebelum menggabungkan laporan.

### Batas penggunaan AI dan pengumpulan

Panduan Tech League hlm. 20 memperbolehkan AI sebagai alat bantu untuk brainstorming, dokumentasi, debugging, dan refactoring. Tim mengerjakan dan memahami implementasi inti serta mendeklarasikan penggunaan AI. Pakai data sintetis. Jangan bagikan kredensial.
**Jadwal tim.** Bekukan fitur internal 4 Januari, rekam demo 90–180 detik pada 5 Januari, dan targetkan unggah 6 Januari 2027 pukul 18.00 WIB. Batas resmi pukul 23.59 WIB.


---

## Pengujian dan hasil akhir

### Daftar uji Ketua Tim

Jalankan setiap skenario dari kondisi awal yang bersih. Isi hasil aktual dan bukti di qa/uji-penerimaan.csv. Bila fungsi rekan belum tersedia, beri tanda uji lokal dan ulangi setelah integrasi.

| ID | Skenario | Hasil yang harus bisa diperiksa |
|---|---|---|
| T04 | Unggah tanpa validasi, lalu terima empat berkas | Sebelum tinjauan tetap 8.500 kg. Setelahnya 9.500 kg dan G2 tidak tersedia |
| T05 | Terima enam berkas dan jalankan tiga strategi | Cocok dengan hasil-acuan.csv. Tidak ada lot tertahan atau stok lama yang ikut |
| T07 | Pindahkan dua lot ke satu petani di data uji terpisah | Petani hanya dihitung sekali. Semua kg tetap dihitung |
| T09 | Tolak G3, lalu coba unduh atau ubah bukti | Unduhan ditolak. Setelah perubahan, izin lama tidak berlaku |
| T12 | Terbitkan paket sah lalu ulangi permintaan | Satu versi final. Total dan daftar lot konsisten di kedua berkas |
| T24 | Uji sasaran yang tidak mungkin dipenuhi | Tampilkan alasan, tahan alokasi dan penerbitan. Target asli tetap. |

### Kriteria penyerahan

Serahkan data yang dapat dimuat ulang, hasil pembanding dua tenggat, keluaran PDF dan GeoJSON yang konsisten, rekap QA, serta proposal teknis. Pastikan versi demo, repositori, dan video sama.

- Tulis bagian README untuk modul sendiri. Sertakan dependensi, konfigurasi tanpa kredensial, cara menjalankan, contoh berhasil dan cara mengulang kegagalan.
- Uji pada versi bersama. Laporkan kontrak yang belum cocok, pemilik tindak lanjut, dan langkah untuk mereproduksinya.
- Pastikan seluruh anggota dapat menjelaskan kontribusinya. Bukti keberhasilan harus berasal dari aplikasi yang diuji.

### Prompt untuk menutup satu sesi kerja

> Tinjau kemajuan saya terhadap tugas dan ID pengujian di atas. Pisahkan yang benar-benar sudah diuji dari yang masih diasumsikan. Sajikan daftar berkas, hasil uji, kekurangan, dan pesan serah terima singkat untuk rekan terkait. Tandai penggunaan AI yang perlu dicatat tim.

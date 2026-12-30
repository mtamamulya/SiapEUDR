# SiapEUDR v1.3 • Satu pesanan sampai keputusan pengurus

Tujuan demo adalah menjelaskan bagaimana pengurus bisa memenuhi pesanan 10 ton Arabika dalam lima hari ketika baru 8,5 ton yang siap. Pembeli DE-01, mutu A, anggaran Rp900 juta dan prioritas INCLUSIVE. Pesanan dimulai 29 Desember 2026. Tanggal dalam simulasi tidak mengikuti jam komputer.

Jalankan `python -m qa.demo_revisi` dari root. Setiap eksekusi membaca ulang [data sintetis](../data/) tanpa mengubah sumber. Hasil tersimpan di [folder revisi](../output/SiapEUDR-Revisi/). K03 menghitung jumlah, biaya dan pilihan. K04 menghasilkan pratinjau untuk G2 simulasi. Belum ada eksekusi Gemini, transaksi server, izin G3 atau pesan yang dikirim dalam perintah ini.

## Alur utama dan cabang gagal

| Tahap | Yang berubah | Yang tidak boleh terjadi |
|---|---|---|
| Impor | 14.000 kg tercatat. Sebanyak 8.500 kg siap, 1.800 kg kurang bukti, 1.700 kg ditahan dan 2.000 kg terikat. | Menghitung calon perbaikan sebagai stok siap. |
| Prioritas | Agen menggunakan hasil server untuk mengurutkan kasus menurut batas bukti terdekat, kg terbesar, lalu kode petani. Tampilkan potensi, alasan, dan tanggal. | Menghubungi petani atau membuat tugas sebelum izin. |
| G1 ditolak | Hentikan usulan kontak. Buat satu draf tugas petugas berisi enam kasus. Tunggu G1 baru. | Memakai izin lama atau membuat tugas kedua ketika dimuat ulang. |
| Balasan bebas | R06 menyebut tempat jemur. Minta lokasi kebun dan tandai pin lama untuk dikonfirmasi. Simulasikan pengiriman, proses teks pengguna secara langsung. | Menebak koordinat, mengubah geometri, menyetujui bukti atau menaikkan stok. |
| Empat berkas | Pengurus menerima L085–L088, total tambahan 1.000 kg. Kurang 500 kg. Pesanan tetap terbuka. | Menetapkan lot atau menurunkan target. Cari pasokan terpisah atau minta arahan. |
| Enam berkas | Setelah L089–L090 diterima, 10.300 kg dapat dipertimbangkan. Bandingkan tiga strategi sebelum menetapkan alokasi. | Menganggap urutan balasan pasti sama dengan urutan tugas. |
| Cadangan satu hari | Pengurus mengonfirmasi batas 1 Januari 2027. Naikkan versi pesanan, segarkan snapshot dan hitung ulang INCLUSIVE. | Menjalankan rencana sebelumnya atau mengurangi satu hari lagi dari permintaan pengguna. |
| G2 lalu G3 | Server memeriksa dan mengunci tepat 10.000 kg. Setelah melihat pratinjau, pengurus memutuskan izin terbit terpisah. | Mengizinkan unduhan sebelum G3, setelah versi berubah, atau jika isi kedua berkas berbeda. |

### Mengapa hasil revisi berbeda

| Ukuran | Lima hari, v1 | Empat hari, v2 |
|---|---:|---:|
| Batas siap | 2 Jan 2027 | 1 Jan 2027 |
| Stok lolos pemeriksaan | 10.300 kg | 10.300 kg |
| Stok sesuai tenggat | 10.300 kg | 10.150 kg |
| Berat dipilih | 10.000 kg | 10.000 kg |
| Petani unik | 89 | 88 |
| Biaya pembelian | Rp850.000.000 | Rp847.000.000 |
| Seluruh lot siap | 2 Jan 2027 | 31 Des 2026 |
| Bagian stok pulih yang dipilih | 1.500 kg dari 5 petani | 1.800 kg dari 6 petani |

L079 (150 kg) terlambat. L081 (150 kg) juga keluar agar L087 (300 kg) dapat masuk utuh. Selisih biaya kedua usulan Rp3 juta. Usulan v1 gugur sebelum ada transaksi G2. Tidak ada penggantian diam-diam atas lot yang telah terkunci.

Angka 32, 41 dan 48 petani dalam usulan penguatan adalah contoh ilustratif. Dataset bersama berisi 100 petani, dengan 88, 88 dan 89 petani pada strategi FAST, BALANCED dan INCLUSIVE lima hari. FAST siap paling awal. BALANCED paling murah dari tiga hasil ini. Untuk empat hari, INCLUSIVE dan BALANCED memilih lot yang sama. Gunakan [hasil yang bisa diulang](../output/SiapEUDR-Revisi/perubahan.json) dalam proposal, layar dan poster.

## Kontrak lintas modul

**Ketua dan Riki.** Fungsi Python dipelihara ketua. Server Riki mengambil salinan satu revisi, menjalankan perhitungan, memeriksa ulang, lalu menulis secara atomik. Jangan mengandalkan data usulan yang dikirim browser.

| Fungsi atau atribut | Arti |
|---|---|
| `prioritize_evidence(order, lots)` | Draf per petani untuk bukti MISSING yang layak ditindaklanjuti. Gunakan `evidence_due_on` bila tersedia, dibatasi tenggat pesanan. Baris CLEAR, bebas reservasi dan terpisah secara fisik. |
| `physically_separate` | Nilai true hanya dari konfirmasi pemisahan fisik. Untuk penggantian gunakan `replacement=true`. K03 dan K04 menolak penggantian tanpa konfirmasi tersebut. Fixture mengasumsikan lot disimpan terpisah. |
| `check_plan(order, lots, proposal, strategy)` | Gunakan versi dan snapshot terkini dari server terhadap keluaran K03 tersimpan. Perbedaan versi atau isi pilihan menyebabkan STALE_PLAN. Petakan ke 409, hitung ulang, minta persetujuan baru. Pemeriksaan lokal tidak mengunci stok. |
| `build_package(allocation, plots, audit)` | Menerima G2 aktif. Audit memperbolehkan LOCATION_REVIEW dan RESERVE_DAY. Isi PDF serta GeoJSON hanya data terpilih yang disaring untuk pembeli. Simpan harga, kontak, token dan dokumen mentah di luar paket. |

**Angga.** Tampilkan urutan, nama alat, durasi, hasil ringkas, alasan tindakan dan status menunggu. Jangan tampilkan penalaran privat model. Uji R01–R05, R06, lalu parafrasa bebas. Simpan ID pesanan, versi, langkah selesai dan usulan tertunda. Saat Gemini pulih, lanjutkan dari status server tanpa meminta ulang data atau menggandakan alokasi.

**Riki dan Fira.** Halaman respons terbatas pada satu butir tugas, berlaku hingga waktu yang ditetapkan server, dan bisa dicabut. Tolak kasus lain atau tautan kedaluwarsa. Tidak ada hak G1–G3 bagi pemegang tautan. Minimalkan data yang diteruskan ke model. Tampilkan sumber, tahun, cakupan dan alasan sinyal peta. Tampilan utama menonjolkan kekurangan, tenggat dan keputusan yang menunggu. Pada poster, tampilkan satu contoh pesanan dan QR uji publik. Sediakan akun demo dengan reset yang hanya memulihkan ruang uji terkait.

## Uji manfaat dan kendali

| Metode | Perlakuan |
|---|---|
| A • Spreadsheet | Pengurus menyeleksi dan menindaklanjuti bukti secara manual dengan data dan pengamatan peta yang sama. |
| B • Aplikasi tanpa agen | Pengurus memilih sendiri prioritas dan tindakan. Pemeriksaan, peta, optimasi, akses dan peluang memperbaiki data sama seperti C. |
| C • Aplikasi dengan agen | Agen menyarankan urutan, membaca respons serta menyesuaikan rencana. Pengurus tetap meninjau dan memberikan izin. |

Jalankan `python -m qa.dampak_k05` untuk menyiapkan lembar terpisah. Mulai dari **revisi** untuk demo utama. Skenario **parsial** berhenti setelah empat bukti tersedia, **tetap** memakai lima hari tanpa perubahan. Setiap skenario yang diuji memiliki sembilan sesi, tiga ulangan A/B/C dengan urutan diputar. Gunakan peserta yang sama di dalam satu putaran, versi identik, kondisi awal bersih, peluang perbaikan, balasan dan batas waktu yang sama. Sembilan sesi per skenario merupakan rancangan pengujian tim. Jangan menggabungkan median dari skenario berlainan.

1. Isi `qa/sesi-dampak-{skenario}.csv`. Gunakan alias penguji, versi rilis dan referensi bukti unik. Masukkan daftar kode dipisahkan spasi, tanda minus untuk daftar kosong dan biarkan data yang belum diamati kosong.
2. Catat waktu kerja aktif dan waktu tunggu tanpa tumpang tindih. Hitung satu intervensi untuk setiap keputusan manual pengurus, misalnya memilih tindak lanjut, meminta klarifikasi, memvalidasi satu kelompok bukti atau menyetujui tindakan. Gunakan definisi yang sama pada A, B dan C.
3. Catat lot bermasalah yang ditandai sebelum perbaikan. Rekam lot yang diterima pengurus dan yang benar-benar dialokasikan. Jika gagal, catat sebab di bukti dan isi daftar alokasi dengan tanda minus. Biaya tidak tersedia bila tidak ada alokasi. Ketepatan waktu pada simulasi menilai tanggal siap lot terhadap tenggat, bukan waktu pengiriman aktual.
4. Jalankan ulang perintah. Lihat `qa/dampak-k05-{skenario}.json` untuk hasil per sesi, median dan selisih C dikurangi B. Laporkan waktu, intervensi, galat terlewat, alarm palsu, biaya, petani unik, kg lolos, kg pulih, kg teralokasi dan tingkat pemenuhan. Nilai nol atau hasil yang memburuk wajib tetap terlihat. Perbedaan biaya hanya bermakna jika pesanan berhasil dipenuhi.

Ulangi [24 skenario tim](../qa/templates/uji-penerimaan.csv) pada rilis bersama. Secara khusus uji dua pengurus bersamaan, penolakan unduh, bukti atau stok berubah, layanan model terputus, tautan petani lintas kasus, dan peta tanpa cakupan. Catat jumlah percobaan dan kegagalan. Target nol alokasi ganda dan nol penerbitan tanpa izin belum dibuktikan oleh simulasi lokal.

## Validasi pembeda dan jadwal

Deskripsi [NusaTrace di Innovative Academy UGM](https://iaugm.id/startup/nusatrace) mencakup pemetaan kebun, pelacakan batch panen dan mutu. [Tani Trace di Google Play](https://play.google.com/store/apps/details?id=com.tanitrace.app) menjelaskan pemetaan lahan, pencatatan panen, foto berlokasi dan penelusuran QR. Informasi publik tersebut belum membuktikan ada atau tidaknya pengelolaan revisi satu pesanan secara agentik. Uji langsung sebelum menyatakan keunggulan.

Ketua menyiapkan wawancara 2–3 calon pengguna. Tanyakan pesanan terakhir yang tertahan, bukti yang kurang, siapa yang menindaklanjuti, durasi, perubahan susunan dan hasil akhirnya. Tanyakan pula kapan mereka tetap memilih cara lama. Minta izin mencatat, gunakan alias dan simpan catatan secara privat. Jangan mengklaim wawancara sebelum dilakukan.

- **30–31 Des.** Verifikasi pendaftaran, format data, satu poligon, satu percakapan dan rencana wawancara.
- **1–2 Jan.** Integrasikan alur daring pertama, periksa dari perangkat lain, termasuk kekurangan 500 kg, revisi dan ekspor.
- **3–4 Jan.** Uji A/B/C, perbaiki kegagalan dan bekukan versi. Laporkan keterbatasan.
- **5–6 Jan.** Rekam [demo 150 detik](demo-150.md) sekali jalan. Cocokkan proposal, poster, surat, deklarasi AI, repo, aplikasi dan video. Target internal 6 Januari 2027 pukul 18.00 WIB.

Integrasi WhatsApp, pembacaan dokumen otomatis dan komoditas tambahan ditunda. Peta memberi sinyal pemeriksaan dan paket tidak menjamin kepatuhan EUDR.

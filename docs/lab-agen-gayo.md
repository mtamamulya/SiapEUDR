# Asisten AI di lab Gayo

Pratinjau lokal satu pengurus, satu sesi sintetis DE-01. Semua tab berbagi sesi. Saat lab mulai, A02 menjalankan pesanan contoh yang sudah dikonfirmasi oleh penyiapan lab. Konfirmasi ulang melalui panel instruksi mengganti sesi tersebut. Draf yang belum dikonfirmasi tidak menyentuh stok.

## Menjalankan

Gunakan lingkungan Python proyek yang sudah memuat dependensi lab FastAPI, GIS, LangGraph dan ekspor. Di akar repo, jalankan perintah berikut.

```powershell
$env:LANGSMITH_TRACING="false"
$env:LANGCHAIN_TRACING_V2="false"
$env:PROJ_NETWORK="OFF"
python -m api.agent_lab
```

Di terminal kedua, gunakan dependensi web yang sudah disiapkan. Variabel NEXT_PUBLIC dibaca ketika build.

```powershell
Set-Location web
$env:NEXT_PUBLIC_AGENT_LAB="true"
$env:NEXT_PUBLIC_API_URL="http://127.0.0.1:8041"
$env:NEXT_PUBLIC_TEAM_API="false"
$env:NEXT_PUBLIC_DEMO_MODE="false"
$env:NEXT_PUBLIC_SYNTHETIC_LAB="false"
npm run build
npm run start -- --hostname 127.0.0.1 --port 3041
```

Buka [Asisten AI](http://127.0.0.1:3041/agen). Jangan jalankan build lab untuk rilis tim. Server ini hanya menerima loopback. Profil pengurus simulasi terikat di server. API tim tidak diubah. Hanya /lab menerima tindakan uji, sedangkan /v1 di port 8041 hanya menyediakan proyeksi baca. Ini bukan pengganti autentikasi, otorisasi, atau penyimpanan produksi.

## Alur untuk diuji

1. Pilih pembaca di **Instruksi pesanan** dan tekan **Baca instruksi**. Hilangkan anggaran dari teks untuk menguji permintaan klarifikasi. Gunakan contoh lengkap untuk memulai ulang. A02 menormalkan ton dan rupiah sebelum pengurus meninjau draf.
2. Buka langkah aktivitas untuk melihat fungsi, durasi, kode dan langkah berikutnya. Tinjau enam kasus. Tolak kontak dan isi alasan. Belum ada penugasan sampai G1 revisi kedua disetujui.
3. Setelah G1, buka **Tafsirkan balasan petani** dan pilih **Isi contoh**. Coba L085 untuk tempat jemur, pin uji R02 untuk lokasi rumah, atau L089 untuk keterlambatan surat. Hanya lot yang tercantum dalam izin aktif dapat diperiksa. Draf pertanyaan tidak dikirim. Kontak baru memerlukan G1 tersendiri.
4. Simulasikan bukti masuk. Ini penanda uji, tanpa lampiran atau data pribadi. Stok tetap 8.500 kg. Validasi L085 sampai L088 disertai alasan, lalu dua sisanya. Hasil berturut-turut 9.500 dan 10.300 kg.
5. Bandingkan rencana. Minta satu hari cadangan dan konfirmasi tanggal. Rencana inklusif berubah dari 89 petani ke 88 petani. Periksa selisih Rp3 juta sebelum menyetujui G2.
6. Siapkan pratinjau. Pengurus meninjau ringkasan isi, daftar lot dan identitas berkas privat. Tolak G3 untuk mempertahankan status privat atau setujui agar PDF dan GeoJSON lokal dapat diunduh. Tidak ada publikasi eksternal.

Uji terisolasi dengan `python -m unittest qa.test_agent_lab`. Pengujian membuat server dan basis data sementara sendiri. Rujukan alur terdapat di [PRD Angga](prd/PRD-Angga.md) dan [PRD Fira](prd/PRD-Fira.md).

## Mengaktifkan Gemini

Gunakan variabel lingkungan proses Python atau file lokal `agent/.env` sesuai [contoh konfigurasi](../agent/.env.example). Isi `GEMINI_API_KEY` dan `GEMINI_MODEL` dengan model Gemini yang tersedia bagi akun dan mendukung [keluaran JSON terstruktur](https://ai.google.dev/api/generate-content). Jangan taruh kunci di web, Git, log, maupun chat. Pastikan penelusuran eksternal tetap nonaktif.

Tekan tombol muat ulang di halaman agen. Nama model menandakan konfigurasi terbaca. Koneksi baru terbukti setelah hasil diterima. Saat Gemini dipilih, tindakan membaca instruksi dan memeriksa balasan meneruskan teks sintetis ke Google. Server menambahkan ringkasan kasus untuk balasan. Koordinat pin R02 diperiksa lokal. Hindari data pribadi, lokasi nyata, dan dokumen. Penyaring pola kontak hanya pengaman tambahan.

- A02 meminta kutipan pendukung tiap isian, memeriksa format dan menandai kekurangan. Konfirmasi draf tetap milik pengurus. Hanya skenario sintetis DE-01 lengkap yang bisa menjalankan pemeriksaan stok.
- A01 memeriksa tindakan dari daftar terbatas. Perhitungan GIS, stok, alokasi dan izin tetap di server. Jika respons gagal, tidak ada penggantian otomatis dengan aturan lokal.
- Pada HTTP 429, 503 atau putus koneksi, klien mencoba maksimal dua kali. Bila pemeriksaan balasan dijeda, pilih **Lanjutkan sesi** untuk membaca ulang status. Kirim ulang permintaan pemeriksaan secara eksplisit bila perlu. Memuat ulang status tidak mengulangi persetujuan.

## Bukti pengujian

`python -m unittest qa.test_gemini_lab -v` mengganti transport Google dengan respons uji, tanpa mengirim teks ke Google. Ini mencakup alur HTTP lokal sampai unduhan G3, pembatasan lot, respons tidak valid, kegagalan sementara, pengulangan dan akses bersamaan. Hasil ini tidak mengukur akurasi model.

`python -m qa.gemini_flow --live` menggunakan API Google dengan dua instruksi dan delapan balasan sintetis. Penggunaan dapat mengurangi kuota. Kegagalan sementara dapat menambah satu percobaan per masukan. Server sementara membuat sesi terpisah dari browser. R03 dan R04 diperiksa lewat A01 dan B01 saja karena kebun P095 dan P092 ditahan, di luar daftar G1. Langkah persetujuan pada skrip adalah keputusan penguji sintetis. Hasil dicetak tanpa kunci atau teks balasan.

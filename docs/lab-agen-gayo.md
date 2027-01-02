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

1. Pilih **Baca instruksi**. Hapus satu isian untuk memeriksa permintaan klarifikasi. Gunakan contoh lengkap untuk memulai ulang. Aturan lokal mengubah ton dan rupiah melalui normalisasi A02. Gemini tidak dipanggil.
2. Buka langkah aktivitas untuk melihat fungsi, durasi, kode dan langkah berikutnya. Tinjau enam kasus. Tolak kontak dan isi alasan. Belum ada penugasan sampai G1 revisi kedua disetujui.
3. Setelah menyetujui tugas, buka **Uji balasan petani** dan pilih **Isi contoh**. A01 memeriksa contoh letak tempat jemur dengan aturan lokal. Pertanyaan hanya draf. Pengiriman apa pun perlu G1 tersendiri dan tidak tersedia di lab.
4. Simulasikan bukti masuk. Ini penanda uji, tanpa lampiran atau data pribadi. Stok tetap 8.500 kg. Validasi L085 sampai L088 disertai alasan, lalu dua sisanya. Hasil berturut-turut 9.500 dan 10.300 kg.
5. Bandingkan rencana. Minta satu hari cadangan dan konfirmasi tanggal. Rencana inklusif berubah dari 89 petani ke 88 petani. Periksa selisih Rp3 juta sebelum menyetujui G2.
6. Siapkan pratinjau. Pengurus meninjau ringkasan isi, daftar lot dan identitas berkas privat. Tolak G3 untuk mempertahankan status privat atau setujui agar PDF dan GeoJSON lokal dapat diunduh. Tidak ada publikasi eksternal.

Uji terisolasi dengan `python -m unittest qa.test_agent_lab`. Pengujian membuat server dan basis data sementara sendiri. Rujukan alur terdapat di [PRD Angga](prd/PRD-Angga.md) dan [PRD Fira](prd/PRD-Fira.md).

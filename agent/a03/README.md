# A03 Angga | Simulasi G1 dan pemulihan

Jalankan dari akar SiapEUDR dengan venv A02 (LangGraph 1.x, diuji pada 1.3.6).
Tidak perlu Gemini untuk pengujian kontrol ini.

```powershell
$py = ".\agent\.venv\Scripts\python.exe"
& $py -B -m unittest agent.a03.test_a03 -v
& $py -B -m agent.a03
```

## Demo T03

1. Ketik SETUJU untuk draf A02 sintetis. Periksa 8.500 kg siap, kurang 1.500 kg.
2. G1 CONTACT menampilkan enam calon, total 1.800 kg. Ketik TOLAK dan
   masukkan alasan singkat, misalnya "Gunakan petugas lapangan".
3. G1 FIELD memiliki subject_id dan revision baru. Jumlah tugas masih nol.
   Tekan Enter untuk menjeda, kemudian jalankan perintah --resume yang dicetak
   CLI memakai Python venv. ID pesanan sama. Ketik SETUJU.
4. Hasil WAITING_REPLIES berarti tepat satu FIELD_TASK berisi enam butir.
   Memuat ulang sesi menampilkan ID tugas yang sama. Menolak FIELD akan
   menghentikan alur di BLOCKED. Tidak ada persetujuan otomatis.
5. Periksa tmp/a03/<id>.json. SQLite tmp/a03/demo.sqlite3 menyimpan status
   dan efek simulasi secara atomik. Jangan membagikan berkas sesi atau rahasia.

## Integrasi

Gunakan service.begin(state_akhir_A02) saat WAITING_DATA; build(service,role)
mengembalikan LangGraph. Mulai dengan order_id dan thread_id yang sama.
Gunakan Command(resume=decision(draf_aktif,"APPROVE")) atau "REJECT" dengan alasan.
Pada proses baru, buat ulang graph lalu panggil invoke dengan order_id.
Sesi disimpan sebelum interrupt. Kegagalan pembacaan membatalkan transaksi.
Perubahan snapshot menghentikan alur dan meminta pemeriksaan A02 baru.
Gunakan ID simulasi baru untuk pemeriksaan ulang setelah konflik.

Fira dapat memakai pending, cases, history dan events untuk menampilkan keputusan.
Tampilkan due_on per petani, potensi, alasan, status dan nomor revisi.
Untuk data demo tanpa tanggal khusus, tenggat bukti memakai tenggat pesanan.
Prioritas dihitung oleh planner.prioritize_evidence dengan tenggat terdekat,
kg terbanyak dan kode petani. K03 mengasumsikan lot sintetis terpisah.
Status GIS berasal dari fixture. Tidak ada perubahan stok atau penerimaan bukti.

Riki perlu mengganti DemoService dengan adaptor server terotorisasi. Gunakan
POST /v1/approvals/{id}/decision dengan decision, order_version, subject_id,
revision, reason dan Idempotency-Key. Gate dan order_id mengikat konteks lokal.
Peran harus berasal dari sesi server. Pengecekan ulang versi, izin, pembuatan
tugas dan audit dilakukan atomik oleh backend. Kunci unik per pesanan pada
simulasi hanya mencakup satu siklus G1 dalam demo T03.

## Batas pengujian

A03 menjalankan cabang wajib CONTACT ke FIELD saat ditolak. Ini alur terkontrol
LangGraph, bukan uji interpretasi alasan bebas oleh Gemini. Tidak ada pesan nyata,
G2, G3, alokasi atau koneksi MongoDB. Uji T03 masih perlu diulang bersama server.
Catat bantuan AI untuk rancangan, kode simulasi, dokumentasi dan pengujian.


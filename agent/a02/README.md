# A02 | Angga • draf pesanan dan pemeriksaan awal

Jalankan di akar SiapEUDR melalui PowerShell. Gunakan Python 3.12+ dan venv Angga.
Konfigurasi ini tidak mengubah requirements.txt utama.

```powershell
$py = ".\agent\.venv\Scripts\python.exe"
& $py -m pip install -r agent/a02/requirements.txt
& $py -m unittest agent.a02.test_a02 -v
& $py -m agent.a02 --missing-budget
& $py -m agent.a02 --gemini
```

## Uji manual

1. Mode --missing-budget memakai draf sintetis tanpa anggaran. Berikan Rp900 juta.
   Pastikan tidak ada pemeriksaan saat draf hanya ditampilkan. Enter menolak.
2. Jalankan ulang dan ketik SETUJU saat draf benar. UBAH merevisi satu isian,
   menaikkan versi dan meminta konfirmasi lagi. Gunakan 10 ton atau 10.000 kg.
3. Mode --gemini memakai GEMINI_API_KEY dan GEMINI_MODEL dari environment
   atau agent/.env. Gunakan data sintetis saja. Enter memilih instruksi demo.
   Periksa tanggal 2026-12-29 hingga 2027-01-02, target 10000 kg, nilai
   900000000 IDR, prioritas INCLUSIVE, pembeli DE-01, DE, ARABIKA mutu A.
4. Lihat tmp/a02/demo-*.json. Urutan alat get_inventory, check_documents,
   check_forest_overlap. Keluaran awal 14.000 kg, siap 8.500 kg, kurang bukti
   1.800 kg, ditahan 1.700 kg dan terikat 2.000 kg. WAITING_DATA berarti
   pemeriksaan selesai dengan kekurangan 1.500 kg. READY hanya berarti volume
   awal cukup. Biaya, waktu siap dan lot utuh diperiksa pada tahap optimasi.
5. Laporkan hasil aktual dan kondisi uji. Jangan menyebut simulasi sebagai hasil
   API tim. Uji integrasi harus selesai tanpa skipped untuk memverifikasi LangGraph.

## Kontrak untuk Riki dan Fira

build(extractor, tools, role) membuat graph dengan checkpoint in-memory.
Ekstraktor menerima instruksi mentah. Gemini hanya menyusun draf. LangGraph
mengatur urutan tiga alat baca. Konfirmasi draf bukan persetujuan G1/G2/G3.
Gunakan thread terpisah per pesanan, konfirmasi versi terbaru dan peran dari
sesi server tepercaya saat integrasi. CLI hanya menyimulasikan peran MANAGER.
State sesi hilang saat proses ditutup. Pemulihan lintas proses untuk A03/A05.

DemoTools menggunakan stok CSV awal dan status peta sintetis K03. Tidak
menafsirkan peta langsung. Luas irisan dan cakupan tidak diketahui (null).
Ganti dengan adaptor Riki untuk status aktual, versi dan otorisasi. Periksa
konflik versi di server. Tidak ada penulisan atau penguncian stok.
Fira menerima events dengan seq, tool, duration_ms, result_code, summary,
next_action. Hanya laporan lokal tanpa kredensial disimpan.

Catat bantuan AI dalam penyusunan kode contoh, dokumentasi dan pengujian.
Tim perlu meninjau dan menguasai implementasi sebelum digunakan dalam lomba.


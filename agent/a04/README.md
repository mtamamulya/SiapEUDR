# A04 Angga | Revisi pesanan, G2 dan G3

Simulasi lokal satu pesanan dari A02 dan A03. Peran CLI adalah MANAGER simulasi.
LangGraph menjaga jeda antar keputusan. Tidak ada panggilan Gemini, pengiriman
eksternal, mutasi stok tim, atau transaksi MongoDB. Semua persetujuan dan alokasi
A04 hidup selama proses demo. Mulai ulang berarti simulasi baru.

## Jalankan dari root SiapEUDR

```powershell
$py = ".\agent\.venv\Scripts\python.exe"
& $py -m pip install -r export/requirements.txt
& $py -B -m unittest agent.a04.test_a04 -v
& $py -B -m agent.a04
```

1. Masukkan TERIMA dua kali untuk menyimulasikan keputusan pengurus atas
   bukti L085–L088, lalu L089–L090. Unggahan saja tidak mengubah stok.
   Kandidat awal 8.500 kg. Setelah empat bukti 9.500 kg tanpa G2.
   Setelah enam bukti 10.300 kg. Periksa hasil tiga strategi K03.
2. Pada G2 pertama ketik CADANGAN, kemudian SETUJU untuk tenggat empat hari.
   Usulan lama tidak boleh dipakai. Periksa L079 dan L081 keluar, L087 masuk.
   Kandidat 10.150 kg. Pilihan INCLUSIVE 10.000 kg, 88 petani, Rp847 juta.
3. SETUJU untuk G2 versi baru. CLI memperlihatkan ringkasan manifest
   pratinjau privat K04, bukan tautan unduh. SETUJU lagi untuk G3 menghasilkan
   dua file simulasi di tmp/a04/<id>/ beserta log. Periksa penanda data sintetis.
4. Ulangi dengan TOLAK pada G2 untuk mengecualikan susunan yang ditolak.
   Jika tidak ada opsi, BLOCKED meminta arahan baru. TOLAK pada G3
   mempertahankan status privat dan hanya menyimpan log. Tidak ada pengiriman.

## Serah terima

- Angga memanggil planner.plan_lots, planner.check_plan, export.build_package
  dan export.files_for_download milik tim. Tidak menanam kombinasi target di agen.
- DemoOrder menerima sesi WAITING_REPLIES dari G1. CLI memakai sesi sintetis
  baru di direktori temporer. Status peta dari K03, bukan pemindaian GIS baru.
- Backend Riki perlu menyediakan snapshot tepercaya, identitas peran, isolasi
  koperasi, penolakan konflik lintas pesanan, transaksi penguncian dan pelepasan
  lot, audit waktu aktual, penyimpanan pratinjau privat serta validasi unduhan.
  Simulasi menguji versi dan duplikasi hanya di satu objek pesanan.
- Fira dapat memakai pending, result.plans, delta, manifest dan events.
  Jangan tampilkan stok kandidat sebagai jumlah yang sudah dialokasikan.
- T06 diuji dengan K03 asli. Dua tes test_real_* perlu dependensi K04.
  Tes mock bukan bukti validitas berkas. Tinjau hasil tanpa skipped sebelum
  mengklaim integrasi ekspor lokal selesai. Uji bersama API tim tetap terpisah.
- Catat bantuan AI untuk kode simulasi, pengujian dan dokumentasi serta tinjau
  logika bersama tim sebelum dipakai di kompetisi.


# SiapEUDR • K03 • Pemilihan lot

Status 30 Desember 2026. Modul Python lokal sesuai PRD ketua v1.3. Belum tersambung ke API, agen, atau penguncian stok G2. Modul planner/ hanya memakai pustaka standar. Diuji dengan Python 3.12.14.

## Cara memakai dari backend

Salin folder planner/ ke lokasi yang dapat diimpor oleh backend. Untuk menguji arsip, buka terminal dari direktori yang berisi planner/ dan qa/. Contoh berikut dapat dijalankan tanpa Pillow.

```python
import json
from pathlib import Path
from planner import plan_lots

payload = json.loads(Path("qa/contoh-snapshot-k03.json").read_text(encoding="utf-8"))
hasil = plan_lots(**payload)
print(hasil["solver_status"], hasil["shortfall_kg"])
for opsi in hasil["plans"]:
    print(opsi["strategies"], opsi["kg"], opsi["cost_idr"], opsi["farmer_count"])

# Contoh menolak seluruh susunan pertama untuk revisi pesanan yang sama
if hasil["plans"]:
    payload["excluded_sets"] = [hasil["plans"][0]["lot_ids"]]
    revisi = plan_lots(**payload)
    print(revisi["solver_status"])
```

Angga memanggil optimize_order(order_id, snapshot_id, excluded_sets). Riki memeriksa koperasi, sesi, dan revisi, memuat snapshot, lalu meneruskan isinya ke plan_lots(order, lots, excluded_sets). Simpan hasil dengan ID rencana dari backend. Jangan memakai kode lot sebagai pengganti ID database kecuali dalam simulasi.

## Kontrak

- order memerlukan target_kg dan budget_idr bilangan bulat positif, commodity, grade, start_on, due_on dalam YYYY-MM-DD WIB, serta priority FAST, BALANCED atau INCLUSIVE. Hari pertama termasuk tanggal mulai. Opsional snapshot_id dan order_version diteruskan ke hasil.
- lots adalah daftar objek. Wajib ada lot_id dan lot_code unik, farmer_id, plot_id, kg, price_idr_kg, ready_on, lot_version dan eligible boolean. Gunakan ID teks, berat kg, biaya rupiah, dan versi berupa bilangan bulat positif. Tanggal siap sebelum mulai dinormalisasi ke tanggal mulai.
- Backend harus mengisi eligible dari pemeriksaan bukti, risiko, status alokasi, versi, dan kecocokan produk. Kirim grade dan commodity pada setiap lot agar keduanya diperiksa ulang. Bila tidak ada, modul menganggap produk telah disaring backend sesuai PRD minimum. Field current_version opsional membandingkan versi terkini dengan lot_version. Tanpa field ini, modul tidak dapat mendeteksi perubahan database sesudah snapshot.
- Status opsional yang juga menyaring lot adalah active_allocation_id, reserved_ref, hold_reason, geo_status, risk_flag dan evidence_state. Dua status risiko harus CLEAR dan bukti harus COMPLETE bila disediakan. Sesuaikan nama dan nilai enum saat menghubungkan database. Jangan mengirim nilai mentah dari CSV tanpa pemeriksaan awal.
- excluded_sets adalah daftar daftar lot_id yang membentuk kombinasi lengkap. Menolak satu susunan tetap membolehkan lotnya dipakai di susunan lain. Kosongkan pengecualian saat memulai revisi baru sesuai keputusan pengurus.
- Input yang melanggar validasi melempar ValueError. Backend dapat memetakannya ke 422. Penolakan akibat perubahan versi saat persetujuan menjadi 409 di layanan transaksi.

## Membaca hasil

plans berisi pilihan unik, pilihan dengan label priority diletakkan pertama jika tersedia. Cek by_strategy sebelum merekomendasikan. Bila BALANCED tidak tersedia, jangan menyebut strategi lain sebagai BALANCED. Setiap opsi memuat strategies, reasons, lot_ids, lot_versions, kg, cost_idr, farmer_count, ready_on, solver_status. Tidak ada efek samping atau persetujuan otomatis.

| Kode | Makna |
|---|---|
| OPTIMAL | Pencarian tuntas, skor terbaik terbukti untuk snapshot tersebut. |
| FEASIBLE | Ditemukan opsi layak sebelum batas pencarian, optimalitas belum terbukti. |
| UNKNOWN | Pencarian belum tuntas dan belum ada opsi untuk tujuan tersebut. |
| INFEASIBLE | Hasil penyaringan atau pencarian tuntas menunjukkan tidak ada opsi. |

available_kg dihitung setelah filter dan tenggat. shortfall_kg hanya menyatakan kekurangan berat. Periksa juga reason, by_strategy dan skipped_kg. INSUFFICIENT_STOCK menunjukkan stok tidak cukup, DEADLINE berarti stok yang terlambat cukup untuk menutup selisih volume, tanpa menjamin kombinasi tepat. NO_EXACT_WEIGHT berarti tidak ada subset lot tepat seberat target dari kandidat tepat waktu. BUDGET_EXCEEDED menunjukkan semua kombinasi tepat terlalu mahal. ALL_EXCLUDED berarti semua opsi layak sudah ditolak. NO_RESERVE_DAY berarti tidak ada pilihan dengan cadangan satu hari di antara kombinasi yang masih diizinkan.

## Algoritma untuk dibahas tim

Program dinamis memproses lot satu petani secara berurutan. Status parsial memuat kg, banyak petani unik, tanggal siap terakhir, serta apakah petani yang sedang diproses sudah dihitung. Cabang yang melebihi target atau tidak mungkin mencapai target dengan sisa berat dibuang. Untuk status yang identik, kelanjutan lot yang mungkin juga identik. Bila ada k susunan ditolak, menyimpan k+1 awalan terbaik menurut biaya dan urutan kode sudah cukup. Paling banyak k hasil akhir untuk kelanjutan yang sama bisa ditolak.

FAST mengutamakan hari, biaya, lalu petani terbanyak. BALANCED mensyaratkan cadangan satu hari, lalu mengutamakan biaya, petani terbanyak, dan hari. INCLUSIVE mengutamakan petani terbanyak, biaya, lalu hari. Jika masih seri, sisihkan kode lot terkecil terlebih dulu agar hasil deterministik. Ketiga strategi berbagi satu pencarian dengan batas default timeout_s=3.0 detik serta batas 150.000 kandidat parsial per langkah. TIME_LIMIT atau STATE_LIMIT berarti hasil belum terbukti optimal. elapsed_ms mencakup validasi dan pembentukan keluaran. Batas waktu bersifat kooperatif.

## Menjalankan QA dari direktori utama

Untuk pengujian dengan dua raster sintetis, pasang Pillow di lingkungan pengujian. Versi yang dipakai saat verifikasi adalah 13.0.0.

    python -m pip install Pillow
    python -m unittest -v qa.test_k03
    python -m qa.demo_k03

Perintah terakhir memuat berkas di data/ dan contoh-integrasi.json, menyusun snapshot lokal dengan qa/validasi_demo.py, lalu menulis qa/hasil-k03.json. Angka acuan hanya dibaca setelah planner selesai. Hasil uji lokal tidak menggantikan validasi peta asli maupun uji persetujuan di API.

| Hari | Strategi | Kg | Biaya | Petani | Siap |
|---|---|---:|---:|---:|---:|
| 5 | FAST | 10.000 | Rp848.500.000 | 88 | 2 |
| 5 | BALANCED | 10.000 | Rp847.000.000 | 88 | 3 |
| 5 | INCLUSIVE | 10.000 | Rp850.000.000 | 89 | 5 |
| 4 | FAST | 10.000 | Rp848.500.000 | 88 | 2 |
| 4 | BALANCED dan INCLUSIVE | 10.000 | Rp847.000.000 | 88 | 3 |

Stok awal 8.500 kg dan stok setelah empat bukti diterima 9.500 kg sama-sama tidak mencukupi. Enam bukti yang diterima menghasilkan 10.300 kg sebelum filter waktu. Bila tenggat empat hari, L079 tidak dapat dipilih dan tersisa 10.150 kg. Uji lokal meliputi 11 tes termasuk 250 kasus kecil dibandingkan dengan enumerasi semua himpunan dan dua variasi satu petani memiliki dua lot. Hasil diukur pada data simulasi.

Sebelum G2, Riki harus memeriksa ulang stok, bukti, kewenangan, versi dan syarat dalam transaksi. Fira menampilkan opsi identik sebagai satu baris berlabel ganda. Tim perlu meninjau serta memahami implementasi dan mencatat bantuan AI dalam pembuatan modul serta pengujian sesuai ketentuan lomba.

## Integrasi revisi v1.3

Panggil `prioritize_evidence(order, lots)` untuk menyusun prioritas tanpa menambah stok. Sediakan `physically_separate=true` dari hasil pemeriksaan dan `evidence_due_on` bila kasus memiliki tenggat tersendiri. Untuk mengganti pasokan, sertakan `replacement=true` pada pesanan. Sebelum G2 panggil `check_plan(order, lots, proposal, "INCLUSIVE")` memakai snapshot server terkini, versi pesanan, dan hasil tersimpan. Periksa ulang dan kunci stok di transaksi backend. Lihat [skenario revisi](penguatan.md).

# A05 | Pemulihan pesanan dan uji T10

Jalankan dari root SiapEUDR dengan Python 3.14 (versi uji), LangGraph dan dependensi ekspor K04.
SQLite tersedia di pustaka standar. Simulasi memakai data contoh dan pengganti HTTP lokal.
Tidak perlu kunci Gemini. Jangan gunakan data petani asli.

```powershell
$py = ".\agent\.venv\Scripts\python.exe"
& $py -m pip install -r agent/a02/requirements.txt -r export/requirements.txt
& $py -B -m unittest discover -s agent -p "test_*.py"
$id = [guid]::NewGuid().ToString("N")
& $py -B -m agent.a05 pause --order $id
& $py -B -m agent.a05 recover --order $id
& $py -B -m agent.a05 check --order $id
```

Gunakan ID baru untuk setiap rangkaian. Untuk meniru putusnya proses, tutup terminal setelah pause.
Buka kembali dari root dan isi ulang $py dan $id memakai ID yang tercetak saat pause.

| Proses | Bukti yang diharapkan | Tugas | Alokasi |
| --- | --- | --- | --- |
| pause | G1 menolak kontak, menyetujui tugas lapangan, HTTP 503 dua kali | 1 | 0 |
| recover | Balasan berhasil, 4 bukti lalu 2 tambahan, hari cadangan dikonfirmasi, G2 disetujui | 1 | 1 |
| check | Balasan tidak memanggil HTTP lagi, pengulangan G2 mempertahankan ID alokasi, pratinjau menunggu G3 | 1 | 1 |

Periksa tmp/a05/<id>-{pause,recover,check}.json. thread_id dan task_id tetap, run_id berubah.
Jumlah alokasi dihitung dari persetujuan G2 pada log lokal. Uji unit juga mencakup G3, unduh ulang,
HTTP 400, 429, timeout, versi usang, persetujuan bersamaan dan kegagalan saat menyimpan.

## Integrasi

Recovery.attach menghubungkan pesanan dengan tugas G1 yang sudah dibuat. SQLite menyimpan status
A03 dan checkpoint A04 di tmp/a05/demo.sqlite3. Simpan berkas ini secara lokal karena memuat
bukti dan berkas ekspor. Recovery.resume memeriksa kembali sesi, tugas, versi dan snapshot
sebelum membuka giliran baru. Maksimal delapan operasi per giliran melalui adaptor.
Satu inspect_reply melakukan maksimal dua percobaan HTTP untuk gangguan sementara.
Recovery.apply hanya menerima pengurus simulasi. Transaksi menyimpan hasil dan penanda operasi
bersama. Sebelum memakai API Riki, hubungkan pembacaan status ke server, validasi identitas
pengurus dan cocokkan kunci idempotensi dengan transaksi server. Demo tidak mengirim pesan.

Untuk Fira, ambil Recovery.trace(oid, after_seq) sesuai urutan seq. Jangan tampilkan seluruh checkpoint.
Alat pemeriksaan meliputi get_inventory, check_documents, check_forest_overlap, inspect_reply
dan get_plot_history (konteks lokal bila diperlukan). Perencanaan menggunakan draft_recovery,
optimize_order, compare_plans dan preview_package. Hanya catat alat yang benar-benar dipanggil.

Contoh format dengan durasi ilustratif. Gunakan berkas JSON hasil eksekusi untuk angka pengujian.

```json
[
  {"seq":4,"tool":"draft_recovery","result_code":"WAIT_G1","duration_ms":1,"summary":"Usulan menunggu pengurus","next_action":"MANAGER"},
  {"seq":10,"tool":"inspect_reply","result_code":"HTTP_503","duration_ms":2,"summary":"Proses dijeda tanpa perubahan stok","next_action":"RESUME"},
  {"seq":12,"tool":"inspect_reply","result_code":"OK","duration_ms":1,"summary":"Balasan ditinjau","next_action":"REQUEST_LOCATION"}
]
```

Deklarasi AI – Codex membantu menyusun implementasi, dokumentasi dan pengujian lokal.
T10 memakai simulasi. Hasil ini tidak menilai akurasi Gemini atau membuktikan integrasi server tim.

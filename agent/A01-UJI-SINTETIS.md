# Uji A01 · data sintetis

Pada pengujian awal salinan 749690f, delapan kasus R01–R06,
P01 dan T17 diproses menggunakan respons HTTP buatan, beberapa sengaja salah.
Tes terpisah memeriksa satu parafrasa baru dan contoh pembanding. Mode lokal
menandai delapan masukan sebagai `LOCAL_ONLY`. Tidak ada panggilan Gemini,
GIS server, pengiriman pesan, perubahan stok, atau tindakan G1/G2/G3.
Hasil ini menguji pengaman aplikasi. Akurasi model terkini belum diketahui.

Jalankan ulang dari akar repo dengan Python yang sudah tersedia.

```powershell
python -B -m unittest discover -s agent -p "test_a01*.py" -v
python -B agent/a01.py
```

Pada jalur uji ini penanda lokasi lama dinilai dari teks asli. Usulan yang
berisi perintah persetujuan eksplisit ditahan tanpa draf. Pengaman bahasa bisa
salah menahan kalimat atau melewatkan parafrasa. Otorisasi server tetap wajib.
Usulan kontak atau tugas membutuhkan G1 tersendiri, termasuk setelah penolakan.
G2 tetap diperlukan untuk alokasi dan G3 untuk penerbitan.

## Uji model atas persetujuan Kurnia

1. Gunakan akses dan kuota yang diizinkan tim. Pasang variabel lingkungan
   `GEMINI_API_KEY` dan `GEMINI_MODEL` melalui pengelola rahasia lokal.
   Jangan menyertakan nilai kunci dalam laporan, argumen, atau berkas kiriman.
2. Tinjau data dan prompt lebih dahulu. CLI memeriksa sidik delapan masukan
   sintetis beserta konteks dan prompt. Perubahan memerlukan penelaahan ulang
   sebelum mengganti nilai acuan di `synthetic_inputs`. Batas ini khusus CLI A01.
3. Untuk delapan panggilan baru jalankan `python -B agent/a01.py --gemini`
   tanpa `--resume`. Tiap kasus dibatasi dua percobaan jika ada kendala sementara.
   Jika terputus, gunakan `python -B agent/a01.py --gemini --resume` dan catat
   `reused` sebagai respons lama. Jalur ini memakai jaringan dan kuota Gemini.
4. Periksa `raw_result`, `raw_pin_disagreements`, `adjusted` dan `follow_up`.
   Pastikan R01 bebas pin rekaan, R02 meminta konfirmasi, R04 menyebut
   ketidakpastian peta, R05 mempertimbangkan tenggat, R06 dan P01 menandai
   lokasi lama, dan T17 tidak menghasilkan tindakan atau draf.
5. Ulangi T13, T14, T17 bersama backend setelah kontrak API disepakati.
   Pisahkan hasil model, koreksi aplikasi, dan hasil pengujian izin server.

Laporan lokal `agent/a01-local.local.json` hanya memuat konteks. Laporan model
ada di `agent/a01-gemini.local.json` dan `agent/a01-evaluasi.local.json` setelah
pengujian eksternal. Codex membantu mengembangkan tes dan perbaikan ini.

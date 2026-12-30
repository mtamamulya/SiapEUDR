# Cara kerja tim SiapEUDR

## Mengirim perubahan pertama

Tanpa akses tulis, pilih [Fork](https://github.com/mtamamulya/SiapEUDR/fork) dari akun GitHub masing-masing. Clone **fork sendiri** ke folder baru. Ganti `USERNAME` dengan username GitHub kamu dan sesuaikan nama branch dengan tugas.

```sh
git clone https://github.com/USERNAME/SiapEUDR.git
cd SiapEUDR
git remote add upstream https://github.com/mtamamulya/SiapEUDR.git
git switch -c feat/a01-balasan
```

Jika sudah diberi akses tulis, clone repo tim langsung dan buat branch dari `main`. Gunakan contoh `feat/a01-balasan`, `feat/b01-peta`, `feat/c01-alur` atau `test/k05-integrasi`. Satu pull request untuk satu perubahan yang bisa diuji.

1. Baca PRD sesuai peran di [docs/prd](docs/prd/). Gunakan [contoh kontrak](contoh-integrasi.json) untuk menyelaraskan tipe data dan status. ID contoh diganti ID server saat integrasi.
2. Kerjakan modul dan tesnya. Jalankan perintah di [README](README.md). Pastikan hasil aktual dilaporkan dan galat dapat diulang.
3. Periksa daftar file. Tambahkan hanya file yang relevan. Contoh untuk perubahan Angga di folder agen berikut ini.

```sh
git status --short
git add agent/
git diff --cached
git commit -m "A01: uji klasifikasi balasan petani"
git push -u origin HEAD
```

4. Dari GitHub pilih **Compare & pull request**. Arahkan ke `mtamamulya/SiapEUDR` cabang `main`. Sertakan ID tugas, langkah uji, hasil, dan kendala. Ketua meninjau perubahan bersama pemilik modul terkait. Untuk kontribusi pertama dari fork, pemilik mungkin perlu menyetujui proses CI setelah meninjau kode.
5. Setelah digabung, perbarui salinan untuk tugas berikutnya. Pada fork gunakan `git fetch upstream`, `git switch main`, lalu `git merge --ff-only upstream/main`. Jika clone langsung dari repo tim gunakan `origin` sebagai pengganti `upstream`.

## Batas data dan tanggung jawab

- Impor hanya data dari `data/`. Jangan masukkan `qa/kunci-*`, `qa/hasil-*` atau acuan pengujian ke konteks model dan logika aplikasi.
- Backend memeriksa izin dan menyimpan perubahan stok. Agen memilih alat dan menyusun usulan. Web menampilkan hasil server. Saat kontrak berubah, tulis dampaknya di pull request.
- Gunakan akun demo dan data sintetis. Simpan bukti peserta, tautan privat, surat, rekaman dan identitas di luar repo publik.

## Agenda ketua

| Waktu | Tindakan | Bukti |
|---|---|---|
| Sekarang | Pastikan status pendaftaran dan identitas terdaftar. Klarifikasi ke panitia cakupan bantuan AI dalam penulisan kode. Bagikan repo dan sepakati kontrak dengan tim. | Status pendaftaran, keputusan tim dan satu contoh respons API bersama |
| Saat modul masuk | Tinjau pull request. Cocokkan planner dengan API, urutan persetujuan, dan identitas versi dari web sampai berkas. | Satu commit rilis yang bisa diuji dari awal |
| 3–4 Jan 2027 | Ulangi T04, T05, T07, T09, T12, T24 di aplikasi. Gabungkan 18 skenario lain. Jalankan sembilan sesi per skenario menurut [protokol](docs/penguatan.md). | Hasil dan bukti masing-masing sesi serta 24 skenario |
| 5 Jan | Lengkapi proposal dengan 3–6 tangkapan layar asli. Rekam demo satu pengambilan 90–180 detik pada rilis yang sama. Periksa poster dan QR, serta surat orisinalitas. | Rekaman minimal 720p dan tiga berkas final |
| 6 Jan | Uji tautan repo, aplikasi dan video dari sesi bersih. Target internal unggah pukul 18.00 WIB. Periksa penerimaan sebelum 23.59 WIB. | Bukti pengumpulan privat. Jaga akses hingga 19 Jan pukul 23.59 WIB. |

## Alat QA ketua

- `python -m qa.k05` menguji enam skenario lokal dan membuat `qa/uji-penerimaan.csv` dari templat bila belum ada. Perbarui status setelah menguji rilis bersama.
- `python -m qa.dampak_k05` menyiapkan CSV stok manual dan `qa/sesi-dampak-{skenario}.csv`. Bandingkan spreadsheet, aplikasi tanpa agen dan aplikasi dengan agen selama tiga putaran bergilir per skenario. Semua boleh memperbaiki data. Masukkan kode lot dipisahkan spasi. Tanda `-` menyatakan daftar yang diketahui kosong. Biarkan observasi yang belum ada tetap kosong. Gunakan alias peserta dan satu bukti unik per sesi. Jalankan ulang untuk median.
- `python -m qa.periksa_k05` menyiapkan konfigurasi privat `qa/pengumpulan-k05.json`. Lengkapi secara lokal. Alat ini keluar dengan kode 1 selama ada kekurangan. Pemeriksaan metadata video lokal memerlukan FFprobe. Akses tautan, tanda tangan dan keaslian demo perlu diverifikasi langsung.

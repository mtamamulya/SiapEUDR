# Desain SiapEUDR

## Halaman depan dan gaya cukil

Halaman depan (`/`) menjelaskan masalah dan cara kerja sebelum orang masuk ke aplikasi. Gayanya memasangkan bidang warna rata dengan foto asli dari Aceh Tengah dan Aceh, serta huruf stensil seperti cap karung kopi. Foto tampil utuh tanpa lapisan warna dan diberi keterangan sumber. Huruf stensil (Big Shoulders Stencil) dipakai untuk judul dan angka di halaman depan. Semua angka di sana berasal dari skenario demo. Klaim tentang EUDR mencantumkan sumber resmi.

Ikon digambar sendiri di `src/components/ikon.tsx`, tanpa pustaka ikon. Setiap ikon berupa bidang utuh dengan celah torehan dan satu aksen warna lewat `--ikon-aksen`. Ambil ikon dari berkas itu dan tambahkan gambar baru di sana bila perlu.

## Gerak

Perpindahan halaman memakai View Transition dari React dan diatur di `src/app/gerak.css`. Bilah atas dan menu bawah diam, isi halaman bergeser searah urutan menu, dan penanda menu berpindah ke tujuan. Data halaman lain diambil lebih dulu (`components/workspace/muatan.ts`), jadi halaman terbuka dengan isi. Pilihan gerak terbatas pada perangkat mematikan semua animasi ini.

## Ringkasan

Layar operasional untuk pengurus. Urutan baca dimulai dari pemenuhan pesanan dan tindakan yang menunggu, lalu komposisi stok, kasus per lot, dan data tujuan. Identitasnya mengambil warna hijau tinta, gading dan warna panen dari buah dan daun kopi. Navigasi mendatar berubah menjadi empat pintasan bawah di ponsel.

Gunakan Instrument Sans untuk judul dan angka tabular. Angka primer berukuran besar hanya pada panel pesanan. Hijau, oker, merah tanah dan abu kebiruan menghubungkan legenda dan data. Sertakan teks pada status. Interaksi memberi umpan balik cepat dengan CSS, fokus terlihat dan dukungan gerak terbatas.

Peta tujuan bersifat skematis. Sumber garis darat adalah Natural Earth melalui world-atlas. Semua foto asli, tanpa gambar buatan AI. Pembuat, lisensi, dan halaman asalnya ada di public/assets/foto/SUMBER.md. Lisensi huruf dan data ada di public/assets/gayo.

## Halaman kerja

Stok menempatkan berat setiap kelompok di atas daftar lot dan peta. Warna di daftar menunjukkan status stok. Warna poligon menunjukkan hasil pemeriksaan kebun. Keduanya memiliki label tersendiri. Latar kontur di terrain.svg hanya ilustrasi untuk data sintetis.

Pesanan memakai perhitungan kesiapan dan peta tujuan yang sama dengan Ringkasan. Di layar sempit, tindakan pengurus muncul sebelum peta. Tugas menampilkan daftar dan rincian berdampingan di desktop. Ponsel menampilkan satu kasus setiap kali dipilih.

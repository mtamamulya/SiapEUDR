# C03 · Tugas lapangan

Skenario C03 pada antarmuka Gayo mengikuti C02 dan PRD v1.3. Seluruh contoh memakai data sintetis. Codex membantu membuat prototipe dan pengujian. Tim tetap perlu memeriksa kode, menyepakati kontrak dan mencatat kontribusi AI.

## Mode pengujian

Jalankan dari folder web dengan dependensi yang sudah tersedia. Contoh ini menggunakan Node 24.15.0. Tidak perlu memasang apa pun pada salinan yang sudah disiapkan.

```powershell
$env:NEXT_TELEMETRY_DISABLED='1'
$env:npm_config_offline='true'
$env:NEXT_PUBLIC_SYNTHETIC_LAB='false'
$env:NEXT_PUBLIC_DEMO_MODE='true'
node --test task-demo.test.mjs task-render.test.mjs
node node_modules/eslint/bin/eslint.js src task-demo.test.mjs
node node_modules/next/dist/bin/next build
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3034
```

Buka /tugas dan pilih **Simulasi G1 & bukti**. Untuk lab dan API tim lihat [pilihan mode](README.md).

## Skenario pemeriksaan

1. Buka Ringkasan lalu pilih **Tinjau usulan**, **Buka tugas**, lalu **Simulasi G1 & bukti**. Pastikan stok siap 8.500 kg dan kurang 1.500 kg.
2. Tolak kontak, masukkan alasan sintetis dan konfirmasi. Draf baru memerlukan G1 revisi 2, tanpa tugas aktif. Setujui draf kedua. Satu tugas berisi enam kasus muncul. Persetujuan kontak langsung hanya mencatat simulasi.
3. Pilih Pratinjau sebagai petugas, L085, contoh tempat jemur dan bukti sintetis. Simpan. Pin lama membutuhkan klarifikasi. Balas lagi dengan contoh klarifikasi, lampirkan contoh baru dan centang konfirmasi lokasi. Bukti harus menunggu tinjauan pengurus.
4. Tutup pratinjau, lalu terima bukti untuk L085. Stok simulasi bertambah 100 kg sekali saja. Ulangi untuk L086–L088 hingga 9.500 kg dan L089–L090 hingga 10.300 kg.
5. Ulangi simulasi, pilih konflik 409. Izin lama hilang dan versi meningkat. Ulangi simulasi untuk memulai skenario bersih. Perhitungan ulang membutuhkan server.

## Batas

- Simulasi hanya memakai memori tab. Muat ulang penuh menghapus perubahan. Tidak ada penulisan ke server, pengiriman pesan, pembacaan berkas, perubahan geometri, alokasi G2 atau penerbitan G3.
- Lampiran dan konfirmasi lokasi berupa penanda sintetis. Petunjuk tempat jemur menggunakan kata kunci sederhana untuk contoh R06. Riwayat lokal mencatat interaksi pengguna. Keduanya terpisah dari evaluasi model dan jejak agen.
- Status dan bobot sampel diperiksa terhadap data/stok-demo.csv dan qa/kunci-spasial.csv di tes. Tes HTTP membandingkan luas Gayo dengan B01 hingga toleransi pembulatan 0,00005 ha. Poligon bawaan hanya ditampilkan dalam mode sintetis.
- Mode API memeriksa sesi melalui /v1/me. Halaman tugas MANAGER membaca /v1/orders dan /v1/approvals?active=true memakai klien C02 yang ada. FIELD tidak diberi menu pengurus atau permintaan data tersebut. Server tetap wajib memeriksa identitas, akses dan kepemilikan pada setiap permintaan.
- Masih diperlukan konfirmasi B02/B03 mengenai struktur respons, otorisasi, tugas dan kasus per petugas, unggahan, tinjauan, tautan petani, jejak setelah after_seq, idempotensi, konflik dan pemulihan. Mode API halaman tugas menahan seluruh aksi tulis. Integrasi B01, Gemini, pemulihan agen dan server tim tidak dibuktikan oleh uji frontend ini.

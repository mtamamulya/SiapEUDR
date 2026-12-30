# C01 — Alur Satu Pesanan dari Dasbor sampai G1

## Status sekarang
Ini masih tahap rancangan. Di folder `web/` belum ada aplikasi Next.js, komponen UI, atau adapter data. Jadi semua skenario tes di bawah baru dijalankan nanti setelah tampilannya jadi.

**Batas C01:** fokus di alur satu pesanan dari dasbor sampai keputusan gerbang **G1** (Setuju atau Tolak) dan muat ulang versi terbaru. Panel detail **G2 dan G3** tidak dibahas di sini karena itu bagian **C04**, tapi ringkasan keputusan pengurusnya tetap dipetakan di bawah.

---

## Skenario dasar
Simulasi dimulai tanggal **29 Desember 2026** pakai data tiruan (sintetis):
- **Peran:** MANAGER (pengurus koperasi)
- **Pesanan DE-01:** Arabika mutu A, target **10.000 kg**, anggaran **Rp900 juta**, tenggat **2 Januari 2027**, prioritas **INCLUSIVE**
- **Kondisi stok (total 14.000 kg):** 8.500 kg siap, 1.800 kg kurang bukti, 1.700 kg ditahan, dan 2.000 kg sudah teralokasi

Karena stok siap baru 8.500 kg (masih kurang 1.500 kg dari target), pesanan ini butuh tindak lanjut bukti dulu sebelum kandidat lot bisa diperiksa dan izin G1 ditawarkan.

**Alur utama C01:**
`Ringkasan` → `Stok dan kebun` (kalau perlu) → `Buat/pilih pesanan` → `Detail pesanan (Pemeriksaan)` → `Persetujuan G1` → `Hasil tolak/setuju` → `Muat ulang versi terbaru`

---

## Ringkasan keputusan pengurus (G1–G3)
Semua keputusan penting hanya boleh diklik oleh **MANAGER**, bukan otomatis jalan oleh AI:
- **G1 — Tindak lanjut bukti:** izin sebelum menghubungi petani atau mengirim tugas ke petugas lapangan.
- **G2 — Tetapkan lot (kunci stok):** izin setelah bukti masuk dan dicek ulang, untuk mengunci stok terpilih ke pesanan.
- **G3 — Terbitkan paket pembeli:** izin paling akhir setelah pratinjau PDF & GeoJSON dicek, supaya paket resmi terbit dan tombol unduhnya aktif.

---

## Urutan demo yang disepakati (bukti selesai C01)
`8.500 kg siap` → **G1** (tolak kontak langsung, setujui tugas petugas) → bukti masuk jadi `9.500 kg` (kurang 500 kg) → bukti tambahan masuk jadi `10.300 kg` → **revisi tenggat jadi 4 hari** (2 Jan ke 1 Jan 2027) → **G2** (tetapkan lot) → **G3** (terbitkan paket pembeli).

**Persetujuan tim:**
- [ ] Fira (Antarmuka)
- [ ] Riki (Backend & Kontrak API)
- [ ] Angga (Agen & Event)

---

## Menu dan hak akses tiap peran
Menu utama di layar pengurus selalu sama: **Ringkasan**, **Stok dan kebun**, **Pesanan**, dan **Tugas**. Di bagian atas (header) selalu tampil nama pengguna, peran yang sedang aktif, dan label **Data simulasi** (langsung kelihatan tanpa perlu klik menu).

| Peran / akses | Perangkat utama | Apa yang boleh & tidak boleh |
|---|---|---|
| **MANAGER** (pengurus) | Desktop 1.280 px (tetap responsif) | Bisa buka Ringkasan, Stok dan kebun, Pesanan, Tugas, serta kasih keputusan gerbang G1–G3 sesuai izin server. Di C01 fokus sampai **G1**; semua keputusan G1–G3 wajib diklik manusia, bukan jalan otomatis oleh AI. |
| **FIELD** (petugas lapangan) | HP 360 px | Cuma punya menu **Tugas** miliknya sendiri: baca instruksi, balas teks bebas, pin lokasi (opsional), unggah bukti, dan lihat status tinjauan. Tidak ada G1–G3, unduhan paket, atau akses ke pesanan lain (baik lewat menu maupun URL). |
| **Petani** (tautan khusus) | HP (1 kasus saja) | Cuma lihat instruksi dan form untuk satu tugas yang sah. Tanpa menu koperasi, G1–G3, paket, atau daftar kasus. Kalau tautan kedaluwarsa/dicabut, tampilkan layar akses berakhir tanpa membocorkan data; ID kasus lain wajib ditolak. |

*Catatan:* menyembunyikan menu di UI saja belum cukup—server tetap wajib ngecek hak akses. Setiap peta juga harus punya pasangan daftar/tabel supaya data tetap gampang dibaca tanpa harus mengandalkan peta.

---

## Daftar layar dan kondisinya

| Layar | Isi & aksi utama | Kalau kosong | Kalau loading | Kalau gagal |
|---|---|---|---|---|
| **Ringkasan** | Total stok **14.000 kg**, rincian per kelompok dengan **tautan filter** ke `Stok dan kebun`, serta sorotan wajib: **kekurangan 1.500 kg**, **tenggat 2 Januari 2027**, dan **G1 menunggu** | Belum ada pesanan: tampilkan tombol **Buat pesanan**. Stok kosong: kasih penjelasan singkat | Tampilkan *skeleton* kartu; jangan tampilkan angka `0` seolah itu hasil akhir | Pesan gagal + tombol **Coba lagi**; menu tetap bisa diklik |
| **Stok dan kebun** | Filter stok, unggah CSV/GeoJSON, cek error per baris, konfirmasi data valid. Klik baris → poligon tersorot, begitu juga sebaliknya | Belum ada lot: kasih petunjuk impor & validasi | Status progres unggah/pratinjau yang jelas + placeholder tabel & peta | Error impor tampil per baris. Kalau peta/API gagal, tabel dan tombol **Coba lagi** tetap muncul |
| **Detail kebun** | Kode, luas surat & poligon, sumber/tahun/cakupan peta, sinyal tutupan/kehilangan hutan, alasan tahan, status data, link balik ke lot | Kalau sinyal/cek belum ada: tulis **"Belum ada data"**, jangan langsung dianggap aman | Peta dan metadata dimuat terpisah | Kalau peta gagal, tabel dan metadata tetap tampil lengkap beserta sumber/tahun/cakupan dan alasan gagal |
| **Buat pesanan** | Input teks bebas atau form: pembeli, komoditas/mutu, berat (kg/ton), anggaran, tanggal, prioritas. Tampilkan hasil konversi & tanya kolom yang kurang. **Proses baru jalan setelah konfirmasi** | Form kosong dengan contoh teks dan satuan yang jelas | Tombol simpan/jalankan dikunci selama request; isi form tidak hilang | **422:** pesan tampil dekat kolom yang salah tanpa menghapus isian. **429/503:** tampilkan tahap terakhir & opsi lanjutkan |
| **Detail pesanan — Pemeriksaan** | Versi/status, target vs stok siap, kekurangan, log event server, alasan tindak lanjut, dan **satu tindakan lanjutan yang jelas** | Belum ada event: tulis **"Pemeriksaan belum dijalankan"** beserta tombol jalannya | Event dimuat bertahap; tampilkan indikator **"Memperbarui"** dan `after_seq` | Tampilkan tahap terakhir yang diketahui & tombol muat ulang; jangan mengarang event |
| **Detail pesanan — Pilihan / Paket / Riwayat** | Tab buat tahap lanjutan, revisi, dan riwayat keputusan | Di C01 cukup kasih status **"Belum tersedia"** dan jelaskan kapan tab ini mulai aktif | Placeholder per panel | Error di panel tidak boleh menghapus detail pesanan atau isian lain |
| **Persetujuan G1** | Penerima, jenis bukti/tugas, tenggat, potensi kg, revisi pesanan, alasan saran, tanda mode simulasi, dan tombol **Setujui / Tolak** | Tidak ada izin menunggu: tampilkan status dan tombol balik ke pemeriksaan | Tombol keputusan dikunci hanya selama request dengan label proses | **409:** matikan izin lama dan minta muat ulang. Error lain tampilkan tahap terakhir |
| **Hasil keputusan G1** | Keputusan yang tercatat, versi terbaru pesanan, dan langkah berikutnya | — | Ambil ulang data pesanan dan event terbaru | Kalau status simpan tidak jelas, cek ulang pakai *idempotency key* yang sama (jangan kirim ulang otomatis pakai key baru) |
| **Tugas (pengurus)** | Daftar semua tugas lapangan, status tiap tugas, bukti/balasan masuk, dan tombol tinjau | Belum ada tugas: tampilkan **"Belum ada tugas lapangan"** beserta catatan bahwa tugas baru dibuat setelah G1 disetujui | *Skeleton* baris tugas; jangan tampilkan jumlah `0` seolah data final | Pesan gagal memuat daftar tugas + tombol **Coba lagi**; navigasi tetap bisa dipakai |
| **Tugas petugas (FIELD)** | Daftar tugas milik sendiri di HP 360 px: baca instruksi, balas teks bebas, pin lokasi (opsional), unggah bukti, kirim, dan lihat status tinjauan | Belum ada tugas: tampilkan **"Belum ada tugas untuk kamu"** | *Skeleton* daftar tugas; tombol kirim dikunci selama unggah | Gagal kirim/unggah: pertahankan isi teks & foto sementara, tampilkan pesan gagal + tombol **Coba lagi** |
| **Respons petani** | Halaman khusus lewat tautan satu kasus (tanpa menu koperasi): instruksi singkat, input balasan/bukti, tombol kirim, dan layar sukses | — (satu kasus saja); jika tautan kedaluwarsa/dicabut atau ID kasus lain, tampilkan **"Akses berakhir"** tanpa data kasus | Indikator memuat satu kasus; tombol kirim dikunci selama request | Gagal kirim: isi form tidak hilang, tampilkan pesan error + tombol **Coba lagi** |

**Aturan tampilan & aksesibilitas:**
- Di layar **360 px**, tabel bisa digulir/diringkas dan tombol keputusan tetap kelihatan. Di **1.280 px**, detail pesanan dan stok ditampilkan berdampingan.
- Semua status wajib pakai **teks + ikon/label**, jangan cuma mengandalkan warna.
- Setelah validasi gagal, fokus keyboard otomatis pindah ke ringkasan kesalahan.
- Tampilan responsif tidak boleh memunculkan tombol keputusan pengurus ke peran FIELD atau Petani.

---

## Cara kerja jejak event agen
- Selama pesanan sedang diproses, UI minta event terbaru tiap **2 detik** pakai `after_seq`.
- *Polling* berhenti kalau server bilang proses lagi menunggu manusia/persetujuan, lalu lanjut lagi setelah ada aksi manusia atau instruksi server.
- Setelah ada penolakan, persetujuan, atau revisi, muat ulang versi terbaru pesanan.
- Yang ditampilkan cukup: **waktu, nama fungsi, ringkasan hasil, dan alasan jeda** dari event server.
- Jangan tampilkan isi pikiran internal model, instruksi rahasia, data mentah sensitif, atau animasi palsu yang seolah manggil fungsi.

---

## Data tiruan (fixture lokal) — pisah dari mode rilis
Fixture ini cuma boleh aktif saat ngembang di lokal (misalnya `NEXT_PUBLIC_DEMO_MODE=true` di `.env.local` yang tidak dikomit). Adapter fixture harus dipisah dari klien HTTP produksi: **mode rilis wajib pakai API sungguhan dan tidak boleh diam-diam jatuh ke fixture.**

```json
{
  "mode": "local-fixture",
  "order": {
    "id": "demo-order-01",
    "buyer_alias": "DE-01",
    "country": "DE",
    "commodity": "ARABIKA",
    "grade": "A",
    "target_kg": 10000,
    "budget_idr": 900000000,
    "start_on": "2026-12-29",
    "due_on": "2027-01-02",
    "priority": "INCLUSIVE",
    "order_version": 1,
    "status": "WAITING_DATA"
  },
  "stock_kg": { "total": 14000, "ready": 8500, "missing": 1800, "held": 1700, "allocated": 2000 },
  "approval": { "id": "demo-g1-01", "gate": "G1", "subject_id": "draft-01", "revision": 1 }
}
```

- **Hasil UI yang diharapkan:** Ringkasan menampilkan **total 14.000 kg**, **8.500 kg siap**, **kekurangan 1.500 kg**, **tenggat 2 Januari 2027**, dan **G1 menunggu**. Detail pesanan menampilkan target **10.000 kg**, kekurangan awal **1.500 kg** dari stok siap, dan info **1.800 kg kurang bukti** (jangan dijumlahkan ke stok siap).
- **Catatan status:** fixture pakai `WAITING_DATA` karena `WAITING_APPROVAL` tidak ada di daftar status PRD (`DRAFT`, `CHECKING`, `WAITING_DATA`, `READY`, `ALLOCATED`, `PUBLISHED`, `BLOCKED`). Ini nanti kita pastikan lagi ke Riki.

---

## Contoh format input → output
- **Buat pesanan:** `target_kg=10000`, `budget_idr=900000000`, `due_on=2027-01-02`, `priority=INCLUSIVE` → ringkasan form menampilkan **10.000 kg** dan **Rp900.000.000** sebelum konfirmasi.
- **Tolak G1:** `decision=REJECT`, `order_version=1`, `subject_id=draft-01`, `revision=1` + alasan wajib → UI menampilkan status ditolak lalu memuat ulang status terbaru.
- **Konflik versi:** kirim keputusan versi `1` pas server sudah di versi `2` → server balas `409` (kode contoh `STALE_PLAN`, perlu dikonfirmasi ke Riki karena belum ada di PRD) → izin v1 dimatikan, tampilkan v2, minta user muat ulang / cek lagi.

---

## Skenario tes lokal C01 (dijalankan setelah UI jadi)
Mulai dari fixture bersih di tiap kasus, pakai `Idempotency-Key` yang stabil untuk satu aksi user.

| ID | Langkah tes | Hasil yang diharapkan | Bukti yang dicatat |
|---|---|---|---|
| **F-C01-G1-REJECT** | Buka G1 di v1 → klik **Tolak** → isi alasan `"Minta bantuan petugas lapangan"` → kirim sekali | Status `REJECT` tampil; izin/draf lama tidak bisa disetujui; UI muat versi terbaru dan cuma nawarin opsi tugas petugas sebagai **draf/izin baru** (belum bikin tugas atau kirim pesan sebelum G1 baru disetujui) | Mode fixture, versi sebelum/sesudah, alasan, jumlah request tulis, screenshot |
| **F-C01-409** | Buka G1 di v1 → ubah versi fixture server jadi v2 sebelum submit → kirim keputusan pakai `order_version: 1` (fixture balas `409 STALE_PLAN` sementara sampai kode final dikonfirmasi) | Pesan konflik dan tombol **Hitung ulang / muat ulang** muncul; izin lama mati; v2 tampil; tidak ada tugas/alokasi ganda | Body request, respons 409, versi sebelum/sesudah, jumlah aksi tulis, screenshot |
| **F-C01-409-RETRY** | Setelah 409, muat ulang versi terbaru lalu lakukan aksi baru yang memang diizinkan | Terkirim **satu request baru** pakai versi terbaru dan *idempotency key* baru; tidak ada pengiriman ulang otomatis dari aksi lama | Log request fixture dan status akhir |

**Checklist lulus manual:**
- Teksnya jelas ngejelasin apa yang berubah dan langkah selanjutnya.
- Tombol versi lama tidak bisa diklik lagi, sementara alasan penolakan tetap bisa dibaca.
- Label **Data simulasi** kelihatan jelas dan tidak ada request yang nyasar ke host API saat mode fixture aktif.

---

## Cara ngetes nanti setelah UI selesai
1. Pasang fixture ke adapter lokal terpisah, nyalakan mode demo lokal, pastikan label **Data simulasi** muncul.
2. Jalankan `F-C01-G1-REJECT` dan `F-C01-409` dari data bersih; cek log request, status, versi, dan tombol yang aktif.
3. Cek tampilan di lebar **360 px** dan **1.280 px**, termasuk navigasi cuma pakai keyboard.
4. Matikan mode fixture, pastikan tidak ada fixture yang bocor, lalu arahkan ke URL server uji resmi dari pemilik API.

---

## Yang perlu aku tanyain ke kalian sebelum mulai ngoding

**Riki:**
- Bentuk balasan dari API nanti pas sukses, `409` sama `422` formatnya kayak gimana?
- Kode error konflik versi `409` yang fix dipake nanti apa? Di contoh sementara aku tulis `STALE_PLAN`, di PRD belum ada kodenya.
- Acuan versi pesanan nanti kita pakai `order_version` dari body JSON atau pakai header `ETag`?
- Untuk status G1 yang lagi nunggu keputusan, enaknya tetap pakai `WAITING_DATA` & event nunggu manusia atau mau dibikin status baru?
- Kalau G1 ditolak, balasan server langsung ngembaliin draf tugas petugas, atau cuma bikin event baru aja?

**Angga:**
- Nama event pastinya apa pas agent lagi berhenti nunggu persetujuan dan pas selesai `REJECT`? Biar label yang tampil di UI sama persis kayak yang dikirim server.

**All:**
- Enaknya data tiruan / fixture demo cukup di build lokal aja, atau sekalian dibikinin build demo terpisah?
- **Rekomendasiku:** mending dibikin **build demo terpisah** pakai flag yang eksplisit (hanya untuk **latihan atau pratinjau**), dan **tidak ada fallback ke fixture** di mode rilis.
  - **Alasannya:** kalau tim butuh latihan atau pratinjau tampilan tanpa ribet setup backend lokal, build terpisah ini langsung siap pakai. Tapi sesuai PRD, **mock lokal wajib dimatikan** saat demo yang disajikan sebagai proses nyata—dan karena mode rilis tidak punya fallback ke fixture, kita juga aman dari risiko data tiruan tidak sengaja tampil sebagai hasil integrasi server beneran. Tapi tetep butuh feedback kalian, makasi gusy.
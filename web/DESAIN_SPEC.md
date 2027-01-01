# Arsip desain C02 • Mode terang

Spesifikasi ini menyimpan rancangan awal C02. Untuk perubahan antarmuka gunakan [desain Gayo](DESIGN.md) dan [alur produk](PRODUCT.md). Alur C02 dan aturan pada [PRD Fira](../docs/prd/PRD-Fira.md) serta [PRD Riki](../docs/prd/PRD-Riki.md) tetap berlaku.

---

## 0. Referensi Visual

![Referensi Tampilan Mode Terang SiapEUDR](./public/assets/img/dashboard-ref.png)

- **Lokasi berkas:** `web/public/assets/img/dashboard-light-ref.png` *(sesuaikan nama file bila berbeda)*.
- **Fungsi berkas:** Acuan tata letak, proporsi kartu tanpa outline, *subtle bottom shadow*, sidebar melayang terpisah, header transparan, dan hierarki warna mode terang.
- **Aturan penting untuk AI agent:**
  - Berkas ini **hanya referensi desain**, **jangan** di-render atau di-import ke komponen aplikasi mana pun.
  - Aset gambar yang benar-benar dipakai di UI hanyalah logo `/assets/img/logo-siapeudr.svg`.
  - Jika ada perbedaan kecil antara teks contoh di gambar referensi dan data/fixture di kode (misalnya isi kartu tugas menunggu atau format baris pesanan), **kode PRD dan fixture `src/lib/` selalu menjadi acuan utama**, bukan teks di gambar.

---

## 1. Prinsip Visual Utama

1. **Mode Terang Saja (Light-Only)**
   - Tidak ada mode gelap, tidak ada tombol ganti tema, dan tidak memakai kelas Tailwind `dark:`.
2. **Permukaan Tanpa Outline Abu-abu (Borderless Cards)**
   - Hapus `border`, `border-slate-*`, `border-gray-*`, dan `ring-*` abu-abu pada **seluruh kartu utama** di semua halaman (`/`, `/stok`, `/kebun/[id]`, `/pesanan`, `/pesanan/baru`, `/tugas`).
   - Pemisahan kartu dari latar halaman dilakukan sepenuhnya melalui **kontras latar kanvas + `shadow` bawah yang sangat halus** (*subtle bottom shadow*).
   - Pengecualian terbatas: garis pemisah horizontal tipis (`#EEF0F3`) tetap diperbolehkan di dalam baris tabel (`divide-y`), input form (`border` tipis agar batas kolom input jelas secara aksesibilitas), dan poligon peta (`UNKNOWN` wajib garis putus-putus).
3. **Sidebar Melayang Terpisah (Detached Floating Sidebar)**
   - Pada desktop (`lg` ke atas), sidebar tidak menempel penuh ke tepi jendela: berikan margin luar (`16px` / `m-4`), sudut membulat `16px` (`rounded-2xl`), latar putih `#FFFFFF`, tanpa outline abu-abu, dan bayangan bawah halus yang sama dengan kartu.
   - Tinggi sidebar mengikuti tinggi layar dengan aman (`lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]`).
4. **Header Tanpa Background (Transparent Canvas Header)**
   - Header/topbar halaman **tidak memiliki background warna sendiri**, tidak memiliki `border-b`, dan tidak memiliki `shadow`.
   - Konten header (judul halaman, subjudul, dan tombol aksi utama atau identitas peran di ponsel) tampil langsung di atas latar kanvas `#F5F6F8`.
5. **Satu Keluarga Font Seragam**
   - Gunakan **satu** jenis font modern sans-serif di seluruh aplikasi: **`Plus Jakarta Sans`** (melalui `next/font/google` pada `web/src/app/layout.tsx`).
   - Hapus pemakaian font monospace terpisah (`font-mono`) pada kode/angka agar tipografi seragam; gunakan kelas `tabular-nums` untuk seluruh angka `kg`, `Rp`, luas `ha`, persentase, dan tanggal agar tetap rata vertikal di tabel dan KPI.

---

## 2. Design Tokens (`web/src/app/globals.css`)

| Token | Nilai | Penggunaan |
|---|---|---|
| `--bg-canvas` | `#F5F6F8` | Latar utama halaman (`body`) dan area header transparan |
| `--bg-surface` | `#FFFFFF` | Seluruh kartu konten dan sidebar melayang |
| `--bg-subtle` | `#F8F9FB` | Header tabel ringan, blok metrik turunan tanpa garis tepi |
| `--bg-active-nav` | `#EEF4F1` | Latar item navigasi aktif di sidebar |
| `--brand-primary` | `#1F4A3A` | Tombol aksi primer, teks menu aktif, bar stok siap |
| `--brand-primary-hover` | `#17392C` | Hover tombol primer |
| `--brand-accent` | `#C67D24` | Penanda peringatan, Gerbang G1–G3, segmen kekurangan stok |
| `--text-primary` | `#0F172A` | Judul halaman, nilai KPI, nama entitas utama |
| `--text-secondary` | `#475569` | Isi tabel, deskripsi kartu, label menu non-aktif |
| `--text-muted` | `#64748B` | Subjudul, metadata kecil, catatan kaki |
| `--divider-soft` | `#EEF0F3` | Garis pemisah baris tabel internal & sekat halus dalam sidebar |
| `--shadow-card` | `0 6px 18px -6px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.03)` | Bayangan bawah halus untuk semua kartu & sidebar melayang |
| `--radius-card` | `16px` (`rounded-2xl`) | Kartu konten utama & sidebar melayang |
| `--radius-control` | `10px` (`rounded-xl` / `rounded-lg`) | Tombol, input, item menu navigasi, filter tab |

### Status Semantik (Wajib Teks + Tint, Bukan Warna Saja)

| Status | Latar Tint | Teks | Titik / Penanda |
|---|---|---|---|
| `SIAP` / `CLEAR` | `#ECF7F1` | `#166534` | Titik `#1F4A3A` + label teks |
| `PERLU DATA` / `REVIEW` / `WAITING_DATA` / `G1–G3` | `#FDF5E8` | `#9A5B13` | Titik `#C67D24` + label teks |
| `DITAHAN` / Error | `#FCEEEE` | `#9E352A` | Titik `#B91C1C` + label teks |
| `TERALOKASI` / `UNKNOWN` | `#F1F3F6` | `#334155` | Titik `#64748B` + label teks (di peta wajib garis putus-putus) |

---

## 3. Kerangka Aplikasi (`AppShell.tsx`)

- **Sidebar Desktop (`lg` ke atas):**
  - Melayang terpisah (`m-4`, lebar `w-64`, `rounded-2xl`, `bg-white`, `shadow-card`, tanpa `border`).
  - Bagian atas: logo `/assets/img/logo-siapeudr.svg` (`28×28`, `next/image` dengan `unoptimized`) di samping teks **SiapEUDR** dan subjudul **Koperasi Arabika Gayo**.
  - Menu utama — **tepat 4 item sesuai PRD**: `Ringkasan` (`/`), `Stok dan kebun` (`/stok`), `Pesanan` (`/pesanan`), `Tugas` (`/tugas`).
  - Bagian bawah sidebar: blok identitas dari `GET /me` (nama + lencana peran `MANAGER`/`FIELD`), lencana `Data simulasi` saat mode demo aktif, dan catatan kaki singkat: *"Alat bantu penyaringan data ekspor, bukan jaminan kepatuhan EUDR secara hukum."*
  - **Dilarang menambahkan:** kotak pencarian global, tombol mode gelap, menu pengaturan/profil, atau tombol daftar akun baru.
- **Header Area Konten:**
  - **Tanpa background (`bg-transparent`)**, tanpa `border-b`, tanpa `shadow`.
  - Di desktop (`lg` ke atas), area atas konten langsung ditempati judul halaman dan tombol aksi kontekstual (tidak perlu bar header duplikat berwarna putih di atas judul).
  - Di ponsel (`< lg`), tampilkan bar navigasi ringkas di atas konten tanpa background penuh (atau bar menu tab/drawer bersih yang menyatu dengan kanvas `#F5F6F8`), tetap menampilkan logo, identitas peran, lencana `Data simulasi`, dan 4 tautan menu agar lulus uji lebar **360 px**.

---

## 4. Pemetaan Layout per Halaman

### A. Ringkasan (`/`)
1. **Header transparan:** Judul `Ringkasan`, subjudul total stok (`14.000 kg`), dan tombol primer `+ Buat pesanan` (`/pesanan/baru`).
2. **Baris KPI (4 kartu tanpa outline, `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4`):**
   - `Siap data` (`8.500 kg`), `Kurang bukti` (`1.800 kg`), `Ditahan` (`1.700 kg`), `Teralokasi` (`2.000 kg`).
   - Klik setiap kartu membuka `/stok?group=...`. Efek hover cukup sedikit memperdalam bayangan bawah (`hover:-translate-y-0.5`), tanpa memunculkan outline hijau/abu-abu yang keliru makna.
3. **Grid Utama 2 Kolom (`xl:grid-cols-12 gap-5`):**
   - **Kolom kiri (`xl:col-span-8`, susun vertikal `space-y-5`):**
     - Kartu **Kesiapan stok pesanan aktif**: progress bar horizontal dua segmen (`#1F4A3A` untuk stok siap vs `#C67D24` untuk kekurangan stok) dengan angka `tabular-nums`.
     - Kartu **Pesanan aktif**: tabel datar bersih (header `#F8F9FB`, pemisah baris `#EEF0F3`, tanpa border luar) dengan penulisan konsisten (`Versi 1`, `Belum tersedia` jika anggaran `null`, status titik + teks).
   - **Kolom kanan (`xl:col-span-4`, susun vertikal `space-y-5`):**
     - Kartu prioritas **Menunggu keputusan · Gerbang G1**: penanda aksen garis/titik `#C67D24`, ringkasan kekurangan stok, dan tombol primer penuh lebar menuju alur tinjauan.
     - Kartu **Tugas menunggu**: hanya tampilkan data tugas jika tipe/fixture tugas sudah tersedia di `src/lib/`; jika belum ada, tampilkan kartu kosong jujur yang mengarahkan ke `/tugas` (C03) tanpa mengarang endpoint atau data fiktif baru.

### B. Stok dan kebun (`/stok`)
- Filter kelompok stok berbentuk *segmented chips* tanpa outline keras (aktif `#1F4A3A` teks putih; non-aktif `#FFFFFF` dengan `shadow-card`).
- Panel peta Leaflet (`KebunMap`), panel `ImportPreview`, kotak pencarian, dan tabel/kartu lot seluruhnya memakai permukaan putih `rounded-2xl` tanpa outline abu-abu + `shadow-card`.
- Pertahankan seluruh interaksi dua arah peta ↔ tabel, `?group=...`, legenda teks + garis putus `UNKNOWN`, dan validasi `Polygon`/`MultiPolygon`.

### C. Detail kebun (`/kebun/[id]`)
- Ganti kotak-kotak mini ber-border (*card inside card*) pada ringkasan metrik dengan **grid datar di dalam satu kartu putih** (latar blok `#F8F9FB` tanpa border, atau pemisah garis internal tipis `#EEF0F3`).
- Nilai `null` tetap wajib tampil **`Belum tersedia`** (bukan `0`), status `P094` & kode tak dikenal tetap `UNKNOWN`, dan pesan `geoError` tetap terlihat saat GeoJSON gagal dimuat.

### D. Pesanan (`/pesanan`), Buat Pesanan (`/pesanan/baru`), dan Tugas (`/tugas`)
- Seragamkan penulisan label status, `Versi 1`, format `kg`/`Rp`, dan tampilan kartu tanpa outline abu-abu dengan halaman Ringkasan.
- Pada `/pesanan/baru`, pertahankan seluruh validasi satuan, layar konfirmasi, dan draf `WAITING_DATA` saat anggaran kosong. Input form tetap boleh memiliki border halus (`border-slate-200`) yang berubah fokus ke `#1F4A3A` agar mudah diakses.
- Halaman `/tugas` dan catatan C03–C04 di `/pesanan` tetap jujur menggunakan gaya kartu putih tanpa outline yang seragam.

---

## 5. Daftar Larangan & Validasi Wajib

- **Jangan ubah logika bisnis atau kontrak data:** tidak mengubah `demo-fixture.ts` (khususnya `P094`/`P095`/`P999` `UNKNOWN`, total `14.000 kg`, draf `WAITING_DATA`), `api/index.ts`, atau aturan `Polygon`/`MultiPolygon` di `geo-preview.ts`.
- **Pertahankan struktur Next.js 16:** `usePathname`, `useSearchParams`, dan `useParams` tetap di dalam `<Suspense>`, dan Leaflet tetap `dynamic(..., { ssr: false })`.
- **Aksesibilitas & Uji `T21`:** kontras teks minimal AA, `focus-visible:ring-2 focus-visible:ring-[#1F4A3A]`, tidak ada *horizontal overflow* di lebar **360 px** maupun **1.280 px**.

import Image from "next/image";
import type { ReactNode } from "react";
import { Check, CircleUserRound, FileCheck2, Globe2, Landmark, MapPinned, Sparkles, Sprout } from "@/components/ikon";
import { Gudang } from "@/components/publik/Gudang";
import { TombolDemo } from "@/components/publik/TombolDemo";
import { TombolMasuk } from "@/components/publik/TombolMasuk";

const langkah: { siapa: "agen" | "pengurus"; izin?: string; judul: string; isi: string }[] = [
  { siapa: "pengurus", judul: "Tulis pesanannya", isi: "Cukup dengan kalimat biasa, misalnya “siapkan 10 ton Arabika mutu A untuk Jerman”." },
  { siapa: "agen", judul: "Periksa gudang, dokumen, dan peta", isi: "Agen menghitung stok yang siap, mencari bukti yang kurang, dan mencocokkan kebun dengan peta hutan." },
  { siapa: "pengurus", izin: "G1", judul: "Izinkan tindak lanjut", isi: "Pengurus melihat petani mana yang akan dihubungi dan alasannya. Kalau ditolak, agen mengusulkan cara lain." },
  { siapa: "agen", judul: "Tinjau balasan, susun pilihan lot", isi: "Setelah bukti diterima pengurus, agen membandingkan susunan lot menurut biaya, waktu, dan jumlah petani." },
  { siapa: "pengurus", izin: "G2", judul: "Pilih susunan lot", isi: "Lot baru dikunci untuk pesanan setelah pengurus memilih." },
  { siapa: "agen", judul: "Siapkan berkas", isi: "Ringkasan PDF dan peta kebun GeoJSON disusun hanya dari lot yang terpilih." },
  { siapa: "pengurus", izin: "G3", judul: "Terbitkan dokumen", isi: "Berkas baru bisa diunduh setelah izin terakhir ini." },
];

const LISENSI = "https://creativecommons.org/licenses/by-sa/4.0/deed.id";

/** Foto asli. Sumber dan lisensi lengkap ada di public/assets/foto/SUMBER.md. */
function Foto({ nama, alt, lebar, tinggi, children, utama }: { nama: string; alt: string; lebar: number; tinggi: number; children: ReactNode; utama?: boolean }) {
  return <figure className={"p-foto p-foto-" + nama}>
    <Image src={`/assets/foto/${nama}.webp`} width={lebar} height={tinggi} alt={alt} priority={utama} unoptimized />
    <figcaption>{children}</figcaption>
  </figure>;
}

function Sumber({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export default function LandingPage() {
  return (
    <div className="p-laman g-shell">
      <a className="g-skip" href="#utama">Langsung ke isi</a>
      <section className="p-hero">
        <header className="p-bilah">
          <span className="g-brand"><Image src="/assets/gayo/mark.svg" width={38} height={38} alt="" priority /><span>SiapEUDR</span></span>
          <TombolMasuk />
        </header>
        <div className="p-pembuka" id="utama">
          <h1>Dari 14 ton di gudang, berapa yang bisa dijanjikan?</h1>
          <p>SiapEUDR membantu pengurus koperasi kopi Gayo menjawabnya sebelum menerima pesanan dari Eropa. Agen AI
            memeriksa stok, bukti asal, dan peta kebun. Keputusannya tetap di tangan pengurus.</p>
          <TombolDemo className="g-btn p-utama">Coba demo</TombolDemo>
          <small>Tanpa daftar. Semua data di demo adalah simulasi.</small>
        </div>
        <Foto nama="petik" lebar={1700} tinggi={1070} utama alt="Tangan seorang petani memeriksa buah kopi yang masih hijau di dahannya">
          Petani kopi di Aceh. Foto: <Sumber href="https://commons.wikimedia.org/wiki/File:Coffee_farmer_in_Aceh_(4874878298).jpg">USAID Indonesia</Sumber></Foto>
      </section>

      <section className="p-bagian p-stok" aria-labelledby="p-stok">
        <h2 id="p-stok">Stok ada, buktinya belum tentu</h2>
        <p className="p-pengantar">Contoh dari demo: satu pembeli di Jerman memesan 10.000 kg. Setiap karung di bawah mewakili satu lot di gudang koperasi.</p>
        <Gudang />
      </section>

      <Foto nama="kebun" lebar={1800} tinggi={822} alt="Kebun kopi dan rumah warga di lereng bukit Takengon">
        Kebun kopi di Takengon. Foto: <Sumber href="https://commons.wikimedia.org/wiki/File:Coffee_Plantation_in_Takengon_Aceh_(5281850478).jpg">USAID Indonesia</Sumber></Foto>

      <section className="p-aturan" aria-labelledby="p-aturan">
        <div className="p-bagian">
          <div>
            <h2 id="p-aturan">Sejak 30 Desember 2026, asal kopi harus bisa dibuktikan</h2>
            <p>Aturan antideforestasi Uni Eropa (EUDR) sudah berlaku untuk perusahaan besar dan menengah. Usaha mikro dan
              kecil menyusul pada 30 Juni 2027. Kewajibannya ada pada importir, tetapi datanya berasal dari kebun, jadi
              permintaannya sampai ke koperasi.</p>
            <p className="p-sumber">Sumber: <Sumber href="https://green-forum.ec.europa.eu/deforestation-regulation-implementation_en">jadwal Komisi Eropa</Sumber> dan <Sumber href="https://eur-lex.europa.eu/eli/reg/2023/1115/oj/eng">Peraturan (EU) 2023/1115</Sumber>, pasal 2, 3, dan 9.</p>
          </div>
          <ul>
            <li><MapPinned /><div><h3>Titik setiap kebun</h3><p>Koordinat semua lahan tempat kopi dalam kiriman itu ditanam.</p></div></li>
            <li><Sprout /><div><h3>Bukan dari hutan yang baru dibuka</h3><p>Lahannya tidak mengalami deforestasi setelah 31 Desember 2020.</p></div></li>
            <li><FileCheck2 /><div><h3>Sah menurut hukum setempat</h3><p>Kopi diproduksi sesuai peraturan yang berlaku di negara asalnya.</p></div></li>
          </ul>
        </div>
      </section>

      <section className="p-kerja" aria-labelledby="p-kerja">
        <div className="p-bagian">
          <h2 id="p-kerja">Agen bekerja, lalu berhenti untuk minta izin</h2>
          <p className="p-pengantar">Ada tiga titik yang tidak bisa dilewati agen: G1, G2, dan G3.</p>
          <div className="p-lajur" aria-hidden><span><Sparkles /> Agen AI</span><span><CircleUserRound /> Pengurus</span></div>
          <ol>
            {langkah.map((l) => <li key={l.judul} data-siapa={l.siapa}>
              <span className="p-simpul" aria-hidden>{l.izin ?? (l.siapa === "agen" ? <Sparkles /> : <CircleUserRound />)}</span>
              <div><h3><span className="sr-only">{l.siapa === "agen" ? "Agen AI: " : "Pengurus: "}{l.izin ? "izin " + l.izin + ", " : ""}</span>{l.judul}</h3><p>{l.isi}</p></div>
            </li>)}
          </ol>
        </div>
      </section>

      <section className="p-bagian p-untuk" aria-labelledby="p-untuk">
        <h2 id="p-untuk">Siapa yang terbantu</h2>
        <Foto nama="biji" lebar={1000} tinggi={1500} alt="Dua tangan memeriksa biji kopi mentah dengan sendok kuningan">
          Biji kopi mentah dari Aceh. Foto: <Sumber href="https://commons.wikimedia.org/wiki/File:Agribusiness_Project_-_Coffee_beans_(4874206185).jpg">USAID Indonesia</Sumber></Foto>
        <dl>
          <div><dt><Landmark /> Pengurus koperasi</dt><dd>Tahu berapa kilogram yang aman dijanjikan, apa yang masih kurang, dan siapa yang perlu dihubungi sebelum tenggat.</dd></div>
          <div><dt><CircleUserRound /> Petani</dt><dd>Kalau buktinya belum lengkap, petani diberi kesempatan melengkapi. Kopinya tidak langsung dicoret dari pesanan.</dd></div>
          <div><dt><Globe2 /> Importir</dt><dd>Menerima ringkasan pesanan dan peta kebun untuk lot yang dibeli, sebagai bahan uji tuntasnya sendiri.</dd></div>
        </dl>
        <p className="p-batas"><Check size={20} /> SiapEUDR menyiapkan data untuk pemeriksaan. Aplikasi ini tidak menerbitkan sertifikat dan tidak menyatakan sebuah kiriman lolos EUDR.</p>
      </section>

      <section className="p-penutup">
        <div className="p-bagian">
          <h2>Coba tolak usulan agennya</h2>
          <p>Buka demo, masuk ke Asisten AI, lalu tolak rencana pertama. Lihat bagaimana agen menyusun rencana pengganti.</p>
          <TombolDemo className="g-btn p-utama" tujuan="/agen">Buka Asisten AI</TombolDemo>
        </div>
        <Foto nama="kabut" lebar={1900} tinggi={1266} alt="Kabut pagi di antara perbukitan dataran tinggi Gayo">
          Dataran tinggi Gayo dari Pantan Terong. Foto: <Sumber href="https://commons.wikimedia.org/wiki/File:Dataran_tinggi_Gayo.jpg">Priyombodo</Sumber>, <Sumber href={LISENSI}>CC BY-SA 4.0</Sumber></Foto>
        <footer className="p-bagian">
          <span>SiapEUDR, karya tim untuk GDGoC IPB Tech League</span>
          <span>Foto buah kopi di dalam aplikasi: <Sumber href="https://commons.wikimedia.org/wiki/File:Biji_Kopi.jpg">Weirasi</Sumber>, <Sumber href={LISENSI}>CC BY-SA 4.0</Sumber></span>
          <Sumber href="https://github.com/mtamamulya/SiapEUDR">Kode sumber</Sumber>
        </footer>
      </section>
    </div>
  );
}

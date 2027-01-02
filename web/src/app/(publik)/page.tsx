import Image from "next/image";
import type { ReactNode } from "react";
import { Gudang } from "@/components/publik/Gudang";
import { TombolDemo } from "@/components/publik/TombolDemo";
import { TombolMasuk } from "@/components/publik/TombolMasuk";

const LISENSI = "https://creativecommons.org/licenses/by-sa/4.0/deed.id";
const COMMONS = "https://commons.wikimedia.org/wiki/File:";

function Sumber({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

/** Foto asli. Sumber dan lisensi lengkap ada di public/assets/foto/SUMBER.md. */
function Foto({ nama, alt, lebar, tinggi, children, utama }: { nama: string; alt: string; lebar: number; tinggi: number; children: ReactNode; utama?: boolean }) {
  return <figure className={"p-foto p-foto-" + nama}>
    <Image src={`/assets/foto/${nama}.webp`} width={lebar} height={tinggi} alt={alt} priority={utama} unoptimized />
    <figcaption>{children}</figcaption>
  </figure>;
}

const langkah = [
  { siapa: "Agen AI", judul: "Periksa gudang, dokumen, dan peta",
    isi: "Tulis pesanannya dengan kalimat biasa, misalnya “siapkan 10 ton Arabika mutu A untuk Jerman”. Agen menghitung stok yang siap, mencari bukti yang kurang, dan mencocokkan kebun dengan peta hutan.",
    foto: <Foto nama="karung" lebar={1200} tinggi={1692} alt="Biji kopi mentah dituang ke dalam karung">
      Kopi dari Aceh. Foto: <Sumber href={COMMONS + "Aceh%27s_organic_coffee_beans_(4874404035).jpg"}>USAID Indonesia</Sumber></Foto> },
  { siapa: "Izin G1", judul: "Putuskan petani yang dihubungi",
    isi: "Kamu melihat petani mana yang akan dihubungi dan alasannya. Kalau kamu menolak, agen mengusulkan cara lain.",
    foto: <Foto nama="buah-kopi" lebar={1700} tinggi={703} alt="Buah kopi hijau dan merah di dahan">
      Buah kopi di Aceh Tengah. Foto: <Sumber href={COMMONS + "Biji_Kopi.jpg"}>Weirasi</Sumber>, <Sumber href={LISENSI}>CC BY-SA 4.0</Sumber></Foto> },
  { siapa: "Izin G2", judul: "Pilih susunan lot",
    isi: "Agen membandingkan beberapa susunan menurut biaya, waktu, dan jumlah petani. Lot baru dikunci setelah kamu memilih.",
    foto: <Foto nama="biji" lebar={1000} tinggi={1500} alt="Dua tangan memeriksa biji kopi mentah dengan sendok kuningan">
      Biji kopi mentah dari Aceh. Foto: <Sumber href={COMMONS + "Agribusiness_Project_-_Coffee_beans_(4874206185).jpg"}>USAID Indonesia</Sumber></Foto> },
  { siapa: "Izin G3", judul: "Terbitkan dokumennya",
    isi: "Ringkasan PDF dan peta kebun GeoJSON disusun hanya dari lot yang kamu pilih. Berkasnya baru bisa diunduh setelah izin terakhir ini.",
    foto: <Foto nama="kebun" lebar={1800} tinggi={822} alt="Kebun kopi dan rumah warga di lereng bukit Takengon">
      Kebun kopi di Takengon. Foto: <Sumber href={COMMONS + "Coffee_Plantation_in_Takengon_Aceh_(5281850478).jpg"}>USAID Indonesia</Sumber></Foto> },
];

export default function LandingPage() {
  return (
    <div className="p-laman g-shell">
      <a className="g-skip" href="#utama">Langsung ke isi</a>
      <header className="p-bilah">
        <div className="p-lebar">
          <a href="#utama" className="g-brand" aria-label="SiapEUDR, kembali ke atas"><Image src="/assets/gayo/mark.svg" width={34} height={34} alt="" priority /><span>Siap<span>EUDR</span></span></a>
          <nav aria-label="Isi halaman"><a href="#stok">Contoh stok</a><a href="#cara-kerja">Cara kerja</a><a href="#aturan">Aturan EUDR</a></nav>
          <TombolMasuk />
        </div>
      </header>

      <section className="p-hero" id="utama">
        <Foto nama="petik" lebar={1700} tinggi={1070} utama alt="Tangan seorang petani memeriksa buah kopi yang masih hijau di dahannya">
          Petani kopi di Aceh. Foto: <Sumber href={COMMONS + "Coffee_farmer_in_Aceh_(4874878298).jpg"}>USAID Indonesia</Sumber></Foto>
        <div className="p-lebar p-pembuka">
          <h1>Dari 14 ton di gudang, berapa yang bisa dijanjikan?</h1>
          <p>SiapEUDR membantu koperasi kopi Gayo memeriksa stok, bukti asal, dan peta kebun sebelum menerima pesanan dari Eropa.</p>
          <TombolDemo className="p-tbl p-jingga">Coba demo</TombolDemo>
          <small>Tanpa daftar. Semua data di demo adalah simulasi.</small>
        </div>
      </section>

      <div className="p-isi">
        <section className="p-lebar p-stok" id="stok">
          <div className="p-judul">
            <h2>Stok ada, buktinya belum tentu</h2>
            <p>Contoh dari demo: pembeli di Jerman memesan 10.000 kg. Gudang koperasi menyimpan 14.000 kg, tetapi tidak semuanya bisa dikirim.</p>
          </div>
          <Gudang />
        </section>

        <section className="p-kerja" id="cara-kerja">
          <div className="p-lebar p-judul">
            <h2>Agen bekerja, keputusan tetap di tanganmu</h2>
            <p>Ada tiga titik izin yang tidak bisa dilewati agen: G1, G2, dan G3.</p>
          </div>
          <ol className="p-tumpuk">
            {langkah.map((l) => <li key={l.judul}>
              <div className="p-teks"><span>{l.siapa}</span><h3>{l.judul}</h3><p>{l.isi}</p></div>
              {l.foto}
            </li>)}
          </ol>
        </section>

        <section className="p-aturan" id="aturan">
          <div className="p-lebar">
            <div>
              <h2>Sejak 30 Desember 2026, asal kopi harus bisa dibuktikan</h2>
              <p>Aturan antideforestasi Uni Eropa (EUDR) sudah berlaku untuk perusahaan besar dan menengah. Usaha mikro dan
                kecil menyusul pada 30 Juni 2027. Kewajibannya ada pada importir, tetapi datanya berasal dari kebun, jadi
                permintaannya sampai ke koperasi.</p>
              <p className="p-sumber">Sumber: <Sumber href="https://green-forum.ec.europa.eu/deforestation-regulation-implementation_en">jadwal Komisi Eropa</Sumber> dan <Sumber href="https://eur-lex.europa.eu/eli/reg/2023/1115/oj/eng">Peraturan (EU) 2023/1115</Sumber>, pasal 2, 3, dan 9.</p>
            </div>
            <ul>
              <li><h3>Titik setiap kebun</h3><p>Koordinat semua lahan tempat kopi dalam kiriman itu ditanam.</p></li>
              <li><h3>Bukan dari hutan yang baru dibuka</h3><p>Lahannya tidak mengalami deforestasi setelah 31 Desember 2020.</p></li>
              <li><h3>Sah menurut hukum setempat</h3><p>Kopi diproduksi sesuai peraturan yang berlaku di negara asalnya.</p></li>
            </ul>
          </div>
        </section>

        <div className="p-akhir">
          <section className="p-untuk">
            <div className="p-lebar">
              <h2>Siapa yang terbantu</h2>
              <dl>
                <div><dt>Pengurus koperasi</dt><dd>Tahu berapa kilogram yang aman dijanjikan, apa yang masih kurang, dan siapa yang perlu dihubungi sebelum tenggat.</dd></div>
                <div><dt>Petani</dt><dd>Kalau buktinya belum lengkap, petani diberi kesempatan melengkapi. Kopinya tidak langsung dicoret dari pesanan.</dd></div>
                <div><dt>Importir</dt><dd>Menerima ringkasan pesanan dan peta kebun untuk lot yang dibeli, sebagai bahan uji tuntasnya sendiri.</dd></div>
              </dl>
              <p className="p-batas">SiapEUDR menyiapkan data untuk pemeriksaan. Aplikasi ini tidak menerbitkan sertifikat dan tidak menyatakan sebuah kiriman lolos EUDR.</p>
            </div>
          </section>
          <section className="p-penutup">
            <Foto nama="kabut" lebar={1900} tinggi={1266} alt="Kabut pagi di antara perbukitan dataran tinggi Gayo">
              Dataran tinggi Gayo dari Pantan Terong. Foto: <Sumber href={COMMONS + "Dataran_tinggi_Gayo.jpg"}>Priyombodo</Sumber>, <Sumber href={LISENSI}>CC BY-SA 4.0</Sumber></Foto>
            <div className="p-lebar">
              <h2>Coba tolak usulan agennya</h2>
              <p>Buka demo, tolak rencana pertama, lalu lihat bagaimana agen menyusun penggantinya.</p>
              <TombolDemo className="p-tbl p-hijau p-besar" tujuan="/agen">Buka Asisten AI</TombolDemo>
            </div>
            <footer><div className="p-lebar">
              <span>SiapEUDR, karya tim untuk GDGoC IPB Tech League</span>
              <Sumber href="https://github.com/mtamamulya/SiapEUDR">Kode sumber</Sumber>
            </div></footer>
          </section>
        </div>
      </div>
    </div>
  );
}

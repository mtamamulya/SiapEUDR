import Image from "next/image";
import type { ReactNode } from "react";
import { Check, CircleUserRound, FileCheck2, Globe2, Landmark, MapPinned, Sparkles, Sprout } from "@/components/ikon";
import { Gudang } from "@/components/publik/Gudang";
import { TombolDemo } from "@/components/publik/TombolDemo";
import { TombolMasuk } from "@/components/publik/TombolMasuk";

/** Batas antarbagian berupa torehan pahat. Tinggi tiap torehan tetap, jadi server dan peramban menggambar hal yang sama. */
function TepiPahat() {
  const tinggi = [22, 9, 27, 14, 30, 7, 19, 25, 11, 29, 16, 6, 24, 13, 28, 10, 21, 17, 30, 8, 23, 12, 26, 15];
  const gigi = Array.from({ length: 72 }, (_, i) => {
    const x = i * 20, t = tinggi[(i * 7) % tinggi.length];
    return `L${x + 3} ${31 - t * 0.25}L${x + 9 + (i % 4)} ${32 - t}L${x + 14} ${30 - t * 0.12}`;
  }).join("");
  return <svg className="p-tepi" viewBox="0 0 1440 32" preserveAspectRatio="none" aria-hidden><path d={`M0 32${gigi}L1440 32Z`} /></svg>;
}

const langkah: { siapa: "agen" | "pengurus"; izin?: string; judul: string; isi: string }[] = [
  { siapa: "pengurus", judul: "Tulis pesanannya", isi: "Cukup dengan kalimat biasa, misalnya “siapkan 10 ton Arabika mutu A untuk Jerman”." },
  { siapa: "agen", judul: "Periksa gudang, dokumen, dan peta", isi: "Agen menghitung stok yang siap, mencari bukti yang kurang, dan mencocokkan kebun dengan peta hutan." },
  { siapa: "pengurus", izin: "G1", judul: "Izinkan tindak lanjut", isi: "Pengurus melihat petani mana yang akan dihubungi dan alasannya. Kalau ditolak, agen mengusulkan cara lain." },
  { siapa: "agen", judul: "Tinjau balasan, susun pilihan lot", isi: "Setelah bukti diterima pengurus, agen membandingkan susunan lot menurut biaya, waktu, dan jumlah petani." },
  { siapa: "pengurus", izin: "G2", judul: "Pilih susunan lot", isi: "Lot baru dikunci untuk pesanan setelah pengurus memilih." },
  { siapa: "agen", judul: "Siapkan berkas", isi: "Ringkasan PDF dan peta kebun GeoJSON disusun hanya dari lot yang terpilih." },
  { siapa: "pengurus", izin: "G3", judul: "Terbitkan dokumen", isi: "Berkas baru bisa diunduh setelah izin terakhir ini." },
];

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
        <TepiPahat />
      </section>

      <section className="p-bagian p-stok" aria-labelledby="p-stok">
        <h2 id="p-stok">Stok ada, buktinya belum tentu</h2>
        <p className="p-pengantar">Contoh dari demo: satu pembeli di Jerman memesan 10.000 kg. Setiap karung di bawah mewakili satu lot di gudang koperasi.</p>
        <Gudang />
      </section>

      <section className="p-aturan" aria-labelledby="p-aturan">
        <TepiPahat />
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
        <TepiPahat />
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
        <dl>
          <div><dt><Landmark /> Pengurus koperasi</dt><dd>Tahu berapa kilogram yang aman dijanjikan, apa yang masih kurang, dan siapa yang perlu dihubungi sebelum tenggat.</dd></div>
          <div><dt><CircleUserRound /> Petani</dt><dd>Kalau buktinya belum lengkap, petani diberi kesempatan melengkapi. Kopinya tidak langsung dicoret dari pesanan.</dd></div>
          <div><dt><Globe2 /> Importir</dt><dd>Menerima ringkasan pesanan dan peta kebun untuk lot yang dibeli, sebagai bahan uji tuntasnya sendiri.</dd></div>
        </dl>
        <p className="p-batas"><Check size={20} /> SiapEUDR menyiapkan data untuk pemeriksaan. Aplikasi ini tidak menerbitkan sertifikat dan tidak menyatakan sebuah kiriman lolos EUDR.</p>
      </section>

      <section className="p-penutup">
        <TepiPahat />
        <div className="p-bagian">
          <h2>Coba tolak usulan agennya</h2>
          <p>Buka demo, masuk ke Asisten AI, lalu tolak rencana pertama. Lihat bagaimana agen menyusun rencana pengganti.</p>
          <TombolDemo className="g-btn p-utama" tujuan="/agen">Buka Asisten AI</TombolDemo>
        </div>
        <footer className="p-bagian">
          <span>SiapEUDR, karya tim untuk GDGoC IPB Tech League</span>
          <Sumber href="https://github.com/mtamamulya/SiapEUDR">Kode sumber</Sumber>
        </footer>
      </section>
    </div>
  );
}

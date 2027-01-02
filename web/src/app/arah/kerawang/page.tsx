"use client";
import Link from "next/link";
import localFont from "next/font/local";
import type { StockGroup } from "@/lib/types";
import { ARTI, NAMA, URUT, angka, kg, tanggal, useArah, type Hasil } from "../data";
import { Menu, Tunggu } from "../Bagian";
import s from "./kerawang.module.css";

const huruf = localFont({ src: "../huruf/familjen.woff2", weight: "400 700", display: "swap" });
const WARNA: Record<StockGroup, string> = { ready: "var(--ijo)", missing: "var(--using)", held: "var(--ilang)", allocated: "var(--putih)" };
const C = 400;
const titik = (r: number, a: number) => [C + r * Math.sin(a), C - r * Math.cos(a)].map((v) => v.toFixed(2)).join(" ");
const PUTAR = Math.PI * 2;
function busur(r1: number, r2: number, a: number, b: number) {
  const besar = b - a > Math.PI ? 1 : 0;
  return `M${titik(r1, a)}A${r1} ${r1} 0 ${besar} 1 ${titik(r1, b)}L${titik(r2, b)}A${r2} ${r2} 0 ${besar} 0 ${titik(r2, a)}Z`;
}
/** Dua tali yang saling melilit, seperti ragam puter tali. */
function tali(r: number, n: number, fase: number) {
  const p = Array.from({ length: n * 12 + 1 }, (_, i) => titik(r + 6 * Math.sin((i / 12) * Math.PI + fase), (i / (n * 12)) * PUTAR));
  return "M" + p.join("L") + "Z";
}

function Kain({ d, lot, setLot }: { d: Hasil; lot?: string; setLot: (id?: string) => void }) {
  const total = d.summary.total;
  const mulai = d.items.reduce<number[]>((a, l) => [...a, a[a.length - 1] + l.weight_kg], [0]);
  const petak = Math.ceil(d.target / 1000);
  const ikut = new Set(d.ikut.map((l) => l.id));
  const terpilih = d.items.find((l) => l.id === lot);
  return (
    <svg className={s.kain} viewBox="0 0 800 800" role="group" aria-label={`${d.items.length} lot, ${kg(total)}. Lebar tiap segitiga mengikuti berat lot.`}>
      {Array.from({ length: total / 100 }, (_, i) => {
        const a = (i / (total / 100)) * PUTAR, t = Math.PI / (total / 100);
        return <path key={i} d={`M${titik(366, a - t * .8)}L${titik(i % 10 ? 381 : 394, a)}L${titik(366, a + t * .8)}Z`} fill="var(--using)" />;
      })}
      <circle cx={C} cy={C} r="357" fill="none" stroke="var(--ilang)" strokeWidth="15" />
      <circle cx={C} cy={C} r="357" fill="none" stroke="var(--putih)" strokeWidth="5" strokeDasharray="5 9" />
      <circle cx={C} cy={C} r="343" fill="none" stroke="var(--using)" strokeWidth="2" />
      {d.items.map((l, i) => {
        const a = (mulai[i] / total) * PUTAR, b = (mulai[i + 1] / total) * PUTAR, m = (a + b) / 2, sela = Math.min(.004, (b - a) * .08);
        const calon = d.calon.some((c) => c.id === l.id);
        return (
          <g key={l.id} className={s.lot} data-pilih={lot === l.id || undefined} data-redup={(calon && !ikut.has(l.id)) || undefined}
            role="button" tabIndex={l.group === "ready" && lot !== l.id ? -1 : 0} aria-pressed={lot === l.id}
            aria-label={`${l.lot_code}, ${kg(l.weight_kg)}, ${NAMA[l.group]}`}
            onClick={() => setLot(lot === l.id ? undefined : l.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLot(lot === l.id ? undefined : l.id); } }}>
            <path d={busur(248, 342, a, b)} fill="transparent" />
            <path className={s.gigi} d={`M${titik(252, a + sela)}L${titik(336, m)}L${titik(252, b - sela)}Z`} fill={WARNA[l.group]} />
            {b - a > .12 && <path d={`M${titik(262, a + (b - a) * .3)}L${titik(305, m)}L${titik(262, b - (b - a) * .3)}Z`} fill="var(--kain)" opacity=".82" />}
          </g>
        );
      })}
      <circle cx={C} cy={C} r="243" fill="none" stroke="var(--ilang)" strokeWidth="10" />
      <circle cx={C} cy={C} r="243" fill="none" stroke="var(--kain)" strokeWidth="3" strokeDasharray="3 6" />
      <path d={tali(222, 44, 0)} fill="none" stroke="var(--using)" strokeWidth="2.6" />
      <path d={tali(222, 44, Math.PI)} fill="none" stroke="var(--putih)" strokeWidth="2.6" />
      <circle cx={C} cy={C} r="205" fill="none" stroke="var(--ilang)" strokeWidth="4" />
      {Array.from({ length: petak }, (_, i) => {
        const a = (i / petak) * PUTAR + .018, b = ((i + 1) / petak) * PUTAR - .018;
        const isi = (n: number) => Math.max(0, Math.min(1, (n - i * 1000) / Math.min(1000, d.target - i * 1000)));
        const siap = isi(d.siap), jadi = isi(d.jadi);
        return (
          <g key={i}>
            <path d={busur(160, 196, a, b)} fill="var(--kosong)" />
            {jadi > siap && <path className={s.susul} d={busur(160, 196, a, a + (b - a) * jadi)} fill="var(--using)" />}
            {siap > 0 && <path d={busur(160, 196, a, a + (b - a) * siap)} fill="var(--ijo)" />}
          </g>
        );
      })}
      <circle cx={C} cy={C} r="150" fill="none" stroke="var(--ilang)" strokeWidth="4" />
      {terpilih ? (
        <g textAnchor="middle" fill="var(--putih)">
          <text x={C} y="362" fontSize="24">{terpilih.lot_code} · {terpilih.farmer_code}</text>
          <text x={C} y="425" fontSize="62" fontWeight="700">{angka(terpilih.weight_kg)}</text>
          <text x={C} y="460" fontSize="24" fill={WARNA[terpilih.group]}>kg, {NAMA[terpilih.group].toLowerCase()}</text>
        </g>
      ) : (
        <g textAnchor="middle" fill="var(--putih)">
          <text x={C} y="358" fontSize="24">{d.kurang ? "Masih kurang" : "Target terpenuhi"}</text>
          <text x={C} y="425" fontSize="76" fontWeight="700">{angka(d.kurang || d.siap)}</text>
          <text x={C} y="462" fontSize="24">kg dari {angka(d.target)}</text>
        </g>
      )}
    </svg>
  );
}

export default function Kerawang() {
  const { hasil: d, failed, lot, setLot, pilih, ubah } = useArah();
  if (!d) return <div className={`${s.ruang} ${huruf.className}`}><Tunggu gagal={failed} /></div>;
  return (
    <div className={`${s.ruang} ${huruf.className}`}>
      <header className={s.sisi}>
        <Link href="/" className={s.nama}>SiapEUDR</Link>
        <Menu className={s.menu} />
        <p className={s.sim}>Koperasi Arabika Gayo<br />Data simulasi</p>
      </header>
      <main className={s.utama}>
        <section className={s.gambar} aria-label="Stok koperasi">
          <div className={s.atas}>
            <h1>Pesanan {d.order.buyer_alias}, {d.negara}</h1>
            <p>{kg(d.target)} Arabika mutu {d.order.grade}, tenggat {tanggal(d.order.due_on)}</p>
          </div>
          <Kain d={d} lot={lot} setLot={setLot} />
          <p className={s.baca}>Satu segitiga adalah satu lot, makin lebar makin berat. Cincin dalam adalah isi pesanan, satu petak 1.000 kg.</p>
        </section>
        <section className={s.putus}>
          <h2>{d.cukup.length ? `${d.cukup.length} petani cukup untuk menutup kekurangan` : "Stok siap sudah memenuhi pesanan"}</h2>
          {d.cukup.length > 0 && <p>Lot mereka berjumlah {kg(d.cukupKg)}. Agen mengusulkan menghubungi {d.calon.length} petani, jadi {d.calon.length - d.cukup.length} lainnya menjadi cadangan.</p>}
          <ul className={s.calon}>
            {d.calon.map((l) => (
              <li key={l.id} data-pilih={lot === l.id || undefined}>
                <label>
                  <input type="checkbox" checked={d.ikut.includes(l)} onChange={() => ubah(l)} />
                  <span>{l.farmer_code}</span>
                </label>
                <button onClick={() => setLot(lot === l.id ? undefined : l.id)} aria-label={`Tunjukkan ${l.lot_code} di kain`}>{l.lot_code}</button>
                <i style={{ width: `${(l.weight_kg / d.calon[0].weight_kg) * 100}%` }} aria-hidden />
                <b>{kg(l.weight_kg)}</b>
              </li>
            ))}
          </ul>
          <p className={s.jumlah} aria-live="polite">
            <span>Jika bukti diterima</span>
            <strong>{kg(d.jadi)}</strong>
            <span>{d.jadi >= d.target ? (d.jadi > d.target ? `lebih ${kg(d.jadi - d.target)}` : "tepat sesuai target") : `masih kurang ${kg(d.target - d.jadi)}`}</span>
          </p>
          <Link href="/agen" className={s.tombol}>{d.g1 ? "Tinjau usulan agen" : "Buka Asisten AI"}</Link>
          <p className={s.kecil}>Centang hanya untuk mencoba hitungan. Persetujuan dilakukan di Asisten AI.</p>
          <dl className={s.warna}>
            {URUT.map((g) => (
              <div key={g} data-pilih={pilih?.group === g || undefined}>
                <dt><svg viewBox="0 0 20 18" width="20" aria-hidden><path d="M10 0L20 18H0Z" fill={WARNA[g]} /></svg>{NAMA[g]}</dt>
                <dd>{kg(d.summary[g])}</dd>
                {pilih?.group === g && <dd className={s.arti}>{ARTI[g]}</dd>}
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}

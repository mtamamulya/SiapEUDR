"use client";
import { useState } from "react";
import Link from "next/link";
import localFont from "next/font/local";
import type { LotItem, StockGroup } from "@/lib/types";
import { ARTI, NAMA, angka, kg, tanggal, useArah } from "../data";
import { Menu, Tunggu } from "../Bagian";
import s from "./muatan.module.css";

const huruf = localFont({ src: [
  { path: "../huruf/barlow-500.woff2", weight: "500" }, { path: "../huruf/barlow-600.woff2", weight: "600" }, { path: "../huruf/barlow-700.woff2", weight: "700" },
], display: "swap" });
const tebal = localFont({ src: "../huruf/barlowc-700.woff2", weight: "700", variable: "--tebal", display: "swap" });
const KARUNG = 50, TINGGI = 8;
type Karung = { lot: LotItem; baru: boolean };
const pecah = (lots: LotItem[], baru: boolean): Karung[] =>
  lots.flatMap((lot) => Array.from({ length: Math.round(lot.weight_kg / KARUNG) }, () => ({ lot, baru })));

export default function Muatan() {
  const { hasil: d, failed, lot, setLot, pilih, ubah } = useArah();
  const [buka, setBuka] = useState<StockGroup>("held");
  if (!d) return <div className={`${s.ruang} ${huruf.className}`}><Tunggu gagal={failed} /></div>;
  const siap = d.items.filter((l) => l.group === "ready" && l.ready_on <= d.order.due_on);
  const semua = [...pecah(siap, false), ...pecah(d.ikut, true)];
  const tempat = d.target / KARUNG, lebih = Math.max(0, d.jadi - d.target);
  const tunjuk = (id: string) => setLot(lot === id ? undefined : id);
  const sisa = d.items.filter((l) => l.group === buka);
  return (
    <div className={`${s.ruang} ${huruf.className} ${tebal.variable}`}>
      <header className={s.bilah}>
        <Link href="/" className={s.nama}>SiapEUDR</Link>
        <Menu className={s.menu} />
        <p>Koperasi Arabika Gayo<br />Data simulasi</p>
      </header>
      <section className={s.panggung}>
        <div className={s.kepala}>
          <h1>{d.kurang ? <>Muatan {d.order.buyer_alias} masih kurang {kg(d.kurang)}</> : <>Muatan {d.order.buyer_alias} sudah penuh</>}</h1>
          <p>{kg(d.target)} Arabika mutu {d.order.grade} ke {d.negara}<br />Tenggat {tanggal(d.order.due_on)}</p>
        </div>
        <div className={s.peti} role="img" aria-label={`Terisi ${kg(d.siap)}, bisa menjadi ${kg(Math.min(d.jadi, d.target))} dari ${kg(d.target)}`}>
          <div className={s.isi} style={{ gridTemplateRows: `repeat(${TINGGI}, 1fr)` }}>
            {Array.from({ length: tempat }, (_, i) => {
              const k = semua[i];
              return <i key={i} data-baru={k?.baru || undefined} data-kosong={!k || undefined} data-pilih={(k && lot === k.lot.id) || undefined}
                onClick={k ? () => tunjuk(k.lot.id) : undefined} title={k ? `${k.lot.lot_code}, petani ${k.lot.farmer_code}` : undefined} />;
            })}
          </div>
          <div className={s.pintu} aria-hidden />
        </div>
        <div className={s.ukur}>
          <span style={{ width: `${(d.siap / d.target) * 100}%` }}><b>{kg(d.siap)}</b> siap</span>
          <span><b>{kg(Math.max(0, Math.min(d.jadi, d.target) - d.siap))}</b> bisa menyusul</span>
        </div>
      </section>
      <main className={s.lantai}>
        <section>
          <h2>Menunggu bukti di luar peti</h2>
          <p className={s.ket}>Hilangkan centang untuk menghitung tanpa petani itu. Satu karung di gambar mewakili {KARUNG} kg.</p>
          <ul className={s.calon}>
            {d.calon.map((l) => {
              const ikut = d.ikut.includes(l);
              return (
                <li key={l.id} data-ikut={ikut || undefined} data-pilih={lot === l.id || undefined}>
                  <label>
                    <input type="checkbox" checked={ikut} onChange={() => ubah(l)} />
                    <strong>{kg(l.weight_kg)}</strong>
                    <span>Petani {l.farmer_code}, lot {l.lot_code}</span>
                  </label>
                  <div aria-hidden>{Array.from({ length: l.weight_kg / KARUNG }, (_, i) => <i key={i} />)}</div>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={s.putus}>
          <h2>{d.jadi >= d.target ? "Peti bisa penuh" : "Peti belum penuh"}</h2>
          <dl aria-live="polite">
            <div><dt>Siap sekarang</dt><dd>{kg(d.siap)}</dd></div>
            <div><dt>Dari {d.ikut.length} petani</dt><dd>+ {kg(d.jadi - d.siap)}</dd></div>
            <div><dt>{d.jadi >= d.target ? "Lebih, jadi cadangan" : "Masih kurang"}</dt><dd>{kg(d.jadi >= d.target ? lebih : d.target - d.jadi)}</dd></div>
          </dl>
          <Link href="/agen" className={s.tombol}>{d.g1 ? "Tinjau usulan agen" : "Buka Asisten AI"}</Link>
          <p>Stok baru dihitung siap setelah bukti diterima pengurus.</p>
        </section>
        <section className={s.sisa}>
          <h2>Tidak ikut dimuat</h2>
          <div className={s.pilihan} role="group" aria-label="Kelompok stok">
            {(["held", "allocated"] as StockGroup[]).map((g) => (
              <button key={g} aria-pressed={buka === g} onClick={() => setBuka(g)}>{NAMA[g]} {kg(d.summary[g])}</button>
            ))}
          </div>
          <p>{ARTI[buka]}</p>
          <table><tbody>{sisa.map((l) => (
            <tr key={l.id}><th scope="row"><Link href={"/kebun/" + l.plot_code}>{l.lot_code}</Link></th><td>{l.farmer_code}</td><td>{angka(l.weight_kg)} kg</td></tr>
          ))}</tbody></table>
        </section>
      </main>
      {pilih && <p className={s.info} role="status">{pilih.lot_code}, petani {pilih.farmer_code}, {kg(pilih.weight_kg)}. <Link href={"/kebun/" + pilih.plot_code}>Detail kebun</Link><button onClick={() => setLot(undefined)}>Tutup</button></p>}
    </div>
  );
}

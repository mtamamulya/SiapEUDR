"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import localFont from "next/font/local";
import type { StockGroup } from "@/lib/types";
import { ARTI, NAMA, URUT, angka, kg, tanggal, useArah } from "../data";
import { Menu, Tunggu } from "../Bagian";
import s from "./peta.module.css";

const huruf = localFont({ src: [
  { path: "../huruf/alegreya-400.woff2", weight: "400" }, { path: "../huruf/alegreya-500.woff2", weight: "500" }, { path: "../huruf/alegreya-700.woff2", weight: "700" },
], display: "swap" });
type Kebun = { kode: string; titik: [number, number][] };
const BARAT = 96.8, UTARA = 4.64, SKALA = 29500, X0 = 330, Y0 = 200;
const px = ([lon, lat]: [number, number]) => [X0 + (lon - BARAT) * SKALA, Y0 + (UTARA - lat) * SKALA] as const;

export default function Peta() {
  const { hasil: d, failed, lot, setLot, pilih, ubah } = useArah();
  const [kebun, setKebun] = useState<Kebun[]>([]);
  const [saring, setSaring] = useState<StockGroup>();
  useEffect(() => {
    fetch("/data/kebun-demo.geojson").then((r) => r.json()).then((g) => setKebun(g.features.map(
      (f: { properties: { plot_code: string }; geometry: { coordinates: [number, number][][] } }) => ({ kode: f.properties.plot_code, titik: f.geometry.coordinates[0] }),
    ))).catch(() => undefined);
  }, []);
  if (!d) return <div className={`${s.ruang} ${huruf.className}`}><Tunggu gagal={failed} /></div>;
  const ikut = new Set(d.ikut.map((l) => l.id));
  const lots = new globalThis.Map(d.items.map((l) => [l.plot_code, l]));
  const tunjuk = (id: string) => setLot(lot === id ? undefined : id);
  return (
    <div className={`${s.ruang} ${huruf.className}`}>
      <header className={s.bilah}>
        <Link href="/" className={s.nama}>SiapEUDR</Link>
        <Menu className={s.menu} />
        <p>Koperasi Arabika Gayo, data simulasi</p>
      </header>
      <aside className={s.daftar}>
        <section>
          <h1>{d.order.buyer_alias}, {d.negara}</h1>
          <p>{kg(d.target)} Arabika mutu {d.order.grade}<br />Tenggat {tanggal(d.order.due_on)}</p>
          <div className={s.meter} role="img" aria-label={`Siap ${kg(d.siap)}, bisa menjadi ${kg(d.jadi)} dari ${kg(d.target)}`}>
            <i data-g="ready" style={{ width: `${(d.siap / Math.max(d.target, d.jadi)) * 100}%` }} />
            <i data-g="missing" style={{ width: `${((d.jadi - d.siap) / Math.max(d.target, d.jadi)) * 100}%` }} />
            <b style={{ left: `${(d.target / Math.max(d.target, d.jadi)) * 100}%` }} />
          </div>
          <p className={s.angka}><span><strong>{angka(d.siap)}</strong> kg siap</span><span><strong>{angka(d.kurang)}</strong> kg kurang</span></p>
        </section>
        {d.calon.length > 0 && <section>
          <h2>Kebun yang perlu bukti</h2>
          <ol className={s.calon}>
            {d.calon.map((l) => (
              <li key={l.id} data-pilih={lot === l.id || undefined}>
                <input type="checkbox" aria-label={`Hitung ${l.lot_code}`} checked={ikut.has(l.id)} onChange={() => ubah(l)} />
                <button onClick={() => tunjuk(l.id)}><b>{l.plot_code}</b><span>petani {l.farmer_code}</span><strong>{kg(l.weight_kg)}</strong></button>
              </li>
            ))}
          </ol>
          <p className={s.hitung} aria-live="polite">Dengan {d.ikut.length} kebun ini, stok siap menjadi <b>{kg(d.jadi)}</b>{d.jadi < d.target ? `, masih kurang ${kg(d.target - d.jadi)}.` : d.jadi > d.target ? `, lebih ${kg(d.jadi - d.target)} dari target.` : ", tepat sesuai target."}</p>
          <Link href="/agen" className={s.tombol}>{d.g1 ? "Tinjau usulan agen" : "Buka Asisten AI"}</Link>
        </section>}
      </aside>
      <section className={s.peta} aria-label="Peta kebun">
        <svg viewBox="0 0 1200 1000" preserveAspectRatio="xMidYMid slice">
          <image href="/assets/arah/relief.webp" width="1200" height="1000" preserveAspectRatio="none" />
          {[0, 1, 2, 3, 4].map((i) => {
            const [x] = px([BARAT + i * .005, UTARA]), [, y] = px([BARAT, UTARA - i * .005]);
            return <g key={i} className={s.kisi}>
              <path d={`M${x} 0V1000M0 ${y}H1200`} />
              <text x={x + 5} y={Y0 - 22}>{(BARAT + i * .005).toFixed(3).replace(".", ",")}° BT</text>
              <text x={X0 - 92} y={y - 5}>{(UTARA - i * .005).toFixed(3).replace(".", ",")}° LU</text>
            </g>;
          })}
          {kebun.map((k) => {
            const l = lots.get(k.kode);
            if (!l) return null;
            const t = k.titik.map(px), mati = (saring && saring !== l.group) || (l.group === "missing" && !ikut.has(l.id));
            return (
              <g key={k.kode} className={s.kebun} data-g={l.group} data-redup={mati || undefined} data-pilih={lot === l.id || undefined} role="button" tabIndex={l.group === "ready" ? -1 : 0}
                aria-label={`${k.kode}, ${kg(l.weight_kg)}, ${NAMA[l.group]}`} onClick={() => tunjuk(l.id)} onKeyDown={(e) => e.key === "Enter" && tunjuk(l.id)}>
                <path d={"M" + t.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L") + "Z"} />
                {l.group === "held" && <path className={s.silang} d={`M${t[0].join(" ")}L${t[2].join(" ")}M${t[1].join(" ")}L${t[3].join(" ")}`} />}
              </g>
            );
          })}
          {kebun.length > 0 && !saring && d.calon.map((l) => {
            const k = kebun.find((v) => v.kode === l.plot_code);
            if (!k) return null;
            const t = k.titik.map(px), x = Math.max(t[0][0], t[1][0]), y = Math.max(t[0][1], t[2][1]);
            return <g key={l.id} className={s.tanda} data-redup={!ikut.has(l.id) || undefined} aria-hidden>
              <path d={`M${x + 1} ${y + 1}l13 14V${y + 76}`} /><text x={x + 14} y={y + 95}>{l.plot_code}</text><text x={x + 14} y={y + 114}>{angka(l.weight_kg)} kg</text>
            </g>;
          })}
          <g className={s.jarak}><path d={`M850 905v10h${(SKALA * .5) / 111.3}v-10`} /><text x="850" y="896">500 m</text></g>
        </svg>
        {pilih && <div className={s.rinci} role="status">
          <h3>{pilih.plot_code}, petani {pilih.farmer_code}</h3>
          <p><b>{kg(pilih.weight_kg)}</b>, {NAMA[pilih.group].toLowerCase()}. {ARTI[pilih.group]}</p>
          <Link href={"/kebun/" + pilih.plot_code}>Buka detail kebun</Link>
          <button onClick={() => setLot(undefined)}>Tutup</button>
        </div>}
      </section>
      <footer className={s.legenda} aria-label="Komposisi stok, pilih untuk menyaring peta">
        {URUT.map((g) => (
          <button key={g} data-g={g} aria-pressed={saring === g} style={{ flexGrow: d.summary[g] }} onClick={() => setSaring(saring === g ? undefined : g)}>
            <span>{NAMA[g]}</span><b>{kg(d.summary[g])}</b>
          </button>
        ))}
        <p>{saring ? "Tekan lagi untuk menampilkan semua kebun." : `${d.items.length} kebun. Relief hanya ilustrasi.`}</p>
      </footer>
    </div>
  );
}

"use client";

import { useState } from "react";

// Angka skenario simulasi DE-01, sama dengan yang muncul di aplikasi. Satuan kg.
const kelompok = [
  { id: "siap", kg: 8500, label: "Siap dipakai" },
  { id: "kurang", kg: 1800, label: "Bukti asal belum lengkap" },
  { id: "ditahan", kg: 1700, label: "Ditahan untuk diperiksa" },
  { id: "terikat", kg: 2000, label: "Terikat pesanan lain" },
];
const angka = (kg: number) => kg.toLocaleString("id-ID");

export function Gudang() {
  const [lengkap, setLengkap] = useState(false);
  return (
    <div className="p-gudang" data-lengkap={lengkap}>
      <div className="p-baris">
        <p className="p-angka" aria-live="polite"><strong>{lengkap ? "10.300" : "8.500"} kg</strong> {lengkap
          ? "siap. Pesanan terpenuhi dan masih tersisa 300 kg."
          : "siap. Masih kurang 1.500 kg untuk memenuhi pesanan."}</p>
        <div className="p-tahap" role="group" aria-label="Keadaan gudang">
          <button type="button" aria-pressed={!lengkap} onClick={() => setLengkap(false)}>Sebelum</button>
          <button type="button" aria-pressed={lengkap} onClick={() => setLengkap(true)}>Setelah 6 bukti diterima</button>
        </div>
      </div>
      <div className="p-grafik" role="img" aria-label={`Dari 14.000 kg di gudang, ${lengkap ? "10.300" : "8.500"} kg siap. Pesanan membutuhkan 10.000 kg.`}>
        <span className="p-target">Pesanan 10.000 kg</span>
        <div className="p-batang">{kelompok.map((k) => <i key={k.id} data-k={k.id} style={{ flexGrow: k.kg }} />)}</div>
      </div>
      <ul>
        {kelompok.map((k) => <li key={k.id} data-k={k.id}>
          <span>{lengkap && k.id === "kurang" ? "Bukti diterima" : k.label}</span><b>{angka(k.kg)} kg</b></li>)}
      </ul>
    </div>
  );
}

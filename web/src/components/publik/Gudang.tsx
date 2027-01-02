"use client";

import { useState } from "react";
import { Package } from "@/components/ikon";

// Seratus lot pada skenario simulasi DE-01. Angka sama dengan yang muncul di aplikasi.
const kelompok = [
  { id: "ready", dari: 1, sampai: 84, label: "Siap dipakai", kg: "8.500 kg" },
  { id: "missing", dari: 85, sampai: 90, label: "Bukti asal belum lengkap", kg: "1.800 kg" },
  { id: "held", dari: 91, sampai: 95, label: "Ditahan untuk diperiksa", kg: "1.700 kg" },
  { id: "allocated", dari: 96, sampai: 100, label: "Terikat pesanan lain", kg: "2.000 kg" },
];
const lots = Array.from({ length: 100 }, (_, i) => kelompok.find((k) => i + 1 <= k.sampai)!.id);

export function Gudang() {
  const [lengkap, setLengkap] = useState(false);
  return (
    <div className="p-gudang" data-lengkap={lengkap}>
      <div className="p-karung" role="img" aria-label={lengkap
        ? "100 karung mewakili 100 lot. 90 siap, 5 ditahan, 5 terikat pesanan lain."
        : "100 karung mewakili 100 lot. 84 siap, 6 kurang bukti, 5 ditahan, 5 terikat pesanan lain."}>
        {lots.map((id, i) => <span key={i} data-kelompok={id} style={id === "missing" ? { transitionDelay: (i - 84) * 70 + "ms" } : undefined}><Package /></span>)}
      </div>
      <div className="p-jawab">
        <div className="p-tahap" role="group" aria-label="Keadaan gudang">
          <button type="button" aria-pressed={!lengkap} onClick={() => setLengkap(false)}>Sebelum</button>
          <button type="button" aria-pressed={lengkap} onClick={() => setLengkap(true)}>Setelah 6 bukti diterima</button>
        </div>
        <p className="p-angka" aria-live="polite"><strong key={String(lengkap)}>{lengkap ? "10.300" : "8.500"}</strong> kg siap untuk pesanan 10.000 kg</p>
        <p>{lengkap
          ? "Enam bukti lolos tinjauan pengurus. Pesanan sekarang bisa dipenuhi, dan 300 kg masih tersisa."
          : "Masih kurang 1.500 kg. Enam lot berisi 1.800 kg sebenarnya ada di gudang, hanya bukti asalnya yang belum lengkap."}</p>
        <ul>
          {kelompok.map((k) => <li key={k.id} data-kelompok={k.id} data-lolos={lengkap && k.id === "missing"}>
            <Package size={22} /><span>{lengkap && k.id === "missing" ? "Bukti diterima" : k.label}</span><b>{k.kg}</b></li>)}
        </ul>
      </div>
    </div>
  );
}

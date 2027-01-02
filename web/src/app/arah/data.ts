"use client";
import { useMemo, useState } from "react";
import { loadOverview } from "@/components/workspace/muatan";
import { useResource } from "@/components/workspace/Common";
import { destination, quantity, readiness, total } from "@/components/overview/shared";
import type { LotItem, StockGroup } from "@/lib/types";

export const kg = (n: number) => quantity(n) + " kg";
export const angka = quantity;
export const NAMA: Record<StockGroup, string> = {
  ready: "Siap", missing: "Kurang bukti", held: "Ditahan", allocated: "Teralokasi",
};
export const ARTI: Record<StockGroup, string> = {
  ready: "Bukti asal dan pemeriksaan peta lengkap.",
  missing: "Bukti asal belum ada. Bisa dipakai setelah petani mengirim bukti dan pengurus menerimanya.",
  held: "Hasil pemeriksaan peta perlu ditinjau. Tidak dihitung untuk pesanan.",
  allocated: "Sudah dipakai pesanan lain.",
};
export const URUT: StockGroup[] = ["ready", "missing", "held", "allocated"];
export const MENU: [string, string][] = [
  ["/ringkasan", "Ringkasan"], ["/stok", "Stok & kebun"], ["/pesanan", "Pesanan"], ["/tugas", "Tugas"], ["/agen", "Asisten AI"],
];
export const tanggal = (iso: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
  .format(new Date(iso + "T00:00:00Z"));

/** Data yang sama dengan Ringkasan, ditambah hitungan coba-coba atas lot yang bisa menyusul. */
export function useArah() {
  const { data, failed } = useResource(loadOverview);
  const [lepas, setLepas] = useState<string[]>([]);
  const [lot, setLot] = useState<string>();
  const hasil = useMemo(() => {
    if (!data) return;
    const order = data.orders[0];
    const { target, available, shortage, candidates } = readiness(order, data.items);
    const ikut = candidates.filter((l) => !lepas.includes(l.id));
    let sisa = shortage;
    const cukup = candidates.filter((l) => { const perlu = sisa > 0; sisa -= l.weight_kg; return perlu; });
    const items = URUT.flatMap((g) => data.items.filter((l) => l.group === g));
    return {
      order, negara: order ? destination(order.country) : "", target, siap: available, kurang: shortage, calon: candidates, ikut, cukup,
      cukupKg: total(cukup), jadi: available + total(ikut), items, summary: data.summary,
      g1: data.approvals.some((a) => a.active && a.gate === "G1" && a.order_id === order?.id),
    };
  }, [data, lepas]);
  return {
    hasil, failed, lot, setLot,
    pilih: hasil?.items.find((l) => l.id === lot),
    ubah: (l: LotItem) => setLepas((s) => s.includes(l.id) ? s.filter((id) => id !== l.id) : [...s, l.id]),
  };
}
export type Hasil = NonNullable<ReturnType<typeof useArah>["hasil"]>;

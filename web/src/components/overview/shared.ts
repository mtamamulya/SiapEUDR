import { IS_SYNTHETIC } from "@/lib/api";
import type { LotItem, Order, StockGroup } from "@/lib/types";

export const quantity = (weight: number) => new Intl.NumberFormat("id-ID").format(weight);
export const labels: Record<StockGroup, string> = {
  ready: "Siap",
  missing: "Kurang bukti",
  held: "Ditahan",
  allocated: "Teralokasi",
};
const countries = new Intl.DisplayNames(["id"], { type: "region" });
export const destination = (code: string) =>
  /^[A-Z]{2}$/.test(code) ? (countries.of(code) ?? code) : code;

export const coffee = (order: Order) =>
  order.commodity.charAt(0) + order.commodity.slice(1).toLowerCase() + " · Mutu " + order.grade;

export const total = (lots: LotItem[]) => lots.reduce((sum, lot) => sum + lot.weight_kg, 0);

export function downloadSheet(name: string, rows: (string | number)[][]) {
  const format = (value: string | number) => {
    const text = String(value).replace(/[\r\n]+/g, " ");
    const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = rows.map((row) => row.map(format).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + (IS_SYNTHETIC ? "-sintetis" : "") + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readiness(order: Order | undefined, items: LotItem[]) {
  const target = order?.target_kg ?? 0;
  // Stok koperasi dan volume siap sebelum tenggat dapat berbeda.
  const available = order
    ? total(items.filter((l) => l.group === "ready" && l.ready_on <= order.due_on))
    : 0;
  const shortage = Math.max(0, target - available);
  const percent = target > 0 ? Math.min(100, Math.floor((100 * available) / target)) : 0;
  const candidates = items
    .filter(
      (row) =>
        row.group === "missing" && row.geo_status === "CLEAR" && order && row.ready_on <= order.due_on,
    )
    .sort((a, b) => b.weight_kg - a.weight_kg || a.lot_code.localeCompare(b.lot_code));
  return { target, available, shortage, percent, candidates };
}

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
  link.download = name + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

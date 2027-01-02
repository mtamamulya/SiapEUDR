import type { LotItem, Order, StockGroup } from "@/lib/types";
import { AGENT_LAB } from "@/lib/api/http-client";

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

export function readiness(order: Order | undefined, items: LotItem[]) {
  const target = order?.target_kg ?? 0;
  // Stok koperasi dan volume siap sebelum tenggat dapat berbeda.
  const committed = AGENT_LAB && order && (order.status === "ALLOCATED" || order.status === "PUBLISHED");
  const available = committed ? target : order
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

import type { Approval, LotItem, Order, StockSummary } from "@/lib/types";
import type { Sheet } from "@/lib/xlsx";
import { EVIDENCE_STATUS_LABEL, GEO_STATUS_META, STOCK_GROUPS } from "@/lib/stock-labels";
import { ORDER_STATUS_LABEL } from "@/lib/format";
import { destination, labels, readiness } from "./shared";

export function stockReport(lots: LotItem[]): Sheet {
  return {
    name: "Stok",
    columns: [
      ["Lot", 12], ["Petani", 13], ["Kebun", 13], ["Berat (kg)", 16, "number"],
      ["Status", 19], ["Peta", 15], ["Keterangan peta", 30], ["Bukti", 24],
      ["Tanggal siap", 20, "date"], ["Catatan", 44],
    ],
    rows: lots.map(l => [
      l.lot_code, l.farmer_code, l.plot_code, l.weight_kg, labels[l.group],
      l.geo_status, GEO_STATUS_META[l.geo_status].description, EVIDENCE_STATUS_LABEL[l.evidence_status],
      l.ready_on, l.hold_reason,
    ]),
  };
}

export function overviewReport(summary: StockSummary, order: Order | undefined,
  progress: Pick<ReturnType<typeof readiness>, "available" | "shortage">): Sheet[] {
  const stock: Sheet = {
    name: "Komposisi stok",
    columns: [["Status stok", 25], ["Berat (kg)", 19, "number"]],
    rows: [...STOCK_GROUPS.map(g => [labels[g], summary[g]]), ["Total", summary.total]],
    filter: false, total: true,
  };
  if (!order) return [stock];
  return [{
    name: "Ringkasan",
    columns: [
      ["Pembeli", 20], ["Target (kg)", 18, "number"], ["Siap hingga tenggat (kg)", 32, "number"],
      ["Kekurangan awal (kg)", 29, "number"], ["Tenggat", 19, "date"],
      ["Anggaran (Rp)", 24, "rupiah"], ["Status", 30],
    ],
    rows: [[order.buyer_alias, order.target_kg, progress.available, progress.shortage, order.due_on,
      order.budget_idr ?? "Belum diisi", ORDER_STATUS_LABEL[order.status]]],
    filter: false,
  }, stock];
}

export function orderReport(orders: Order[], lots: LotItem[] | null): Sheet {
  return {
    name: "Pesanan",
    columns: [
      ["Pembeli", 20], ["Negara", 23], ["Komoditas", 18], ["Mutu", 12],
      ["Target (kg)", 18, "number"], ["Kekurangan (kg)", 23, "number"],
      ["Anggaran (Rp)", 24, "rupiah"], ["Tenggat", 19, "date"], ["Status", 30], ["Versi", 12, "number"],
    ],
    rows: orders.map(o => [
      o.buyer_alias, destination(o.country), o.commodity, o.grade, o.target_kg,
      lots ? readiness(o, lots).shortage : null, o.budget_idr, o.due_on, ORDER_STATUS_LABEL[o.status],
      o.order_version,
    ]),
  };
}

export function reviewReport(chosen: LotItem[], order: Order, approval: Approval): Sheet {
  return {
    name: "Daftar tinjauan",
    columns: [
      ["Kode petani", 18], ["Lot", 13], ["Kebun", 15], ["Potensi (kg)", 19, "number"],
      ["Pembeli", 20], ["Batas tinjauan", 22, "date"],
    ],
    rows: chosen.map(l => [
      l.farmer_code, l.lot_code, l.plot_code, l.weight_kg, order.buyer_alias, approval.due_on,
    ]),
  };
}

export function draftReport(cases: LotItem[], order: Order, approval: Approval, saved: Record<string, string>): Sheet {
  return {
    name: "Draf tugas",
    columns: [
      ["Petani", 14], ["Kebun", 14], ["Lot", 13], ["Berat (kg)", 17, "number"],
      ["Tenggat", 19, "date"], ["Pembeli", 20], ["Status", 22], ["Catatan tersimpan", 54],
    ],
    rows: cases.map(l => [
      l.farmer_code, l.plot_code, l.lot_code, l.weight_kg, approval.due_on, order.buyer_alias,
      "Menunggu " + approval.gate, saved[l.id] ?? null,
    ]),
  };
}

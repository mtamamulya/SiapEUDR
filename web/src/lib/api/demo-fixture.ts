import { checks, lots } from "./gayo-sample";
import type {
  Approval,
  CreateOrderInput,
  LotItem,
  Order,
  PlotCheck,
  StockSummary,
  UserMe,
} from "@/lib/types";

export const DEMO_USER: UserMe = {
  id: "demo-manager-01",
  name: "Pengurus Koperasi (simulasi)",
  role: "MANAGER",
  cooperative_name: "Koperasi Arabika Gayo",
  is_demo: true,
};

export const DEMO_STOCK_SUMMARY: StockSummary = {
  total: 14000,
  ready: 8500,
  missing: 1800,
  held: 1700,
  allocated: 2000,
};

const demoOrders: Order[] = [
  {
    id: "demo-order-01",
    buyer_alias: "DE-01",
    country: "DE",
    commodity: "ARABIKA",
    grade: "A",
    target_kg: 10000,
    budget_idr: 900000000,
    start_on: "2026-12-29",
    due_on: "2027-01-02",
    priority: "INCLUSIVE",
    order_version: 1,
    status: "WAITING_DATA",
  },
];

// Status G1 menunggu ditentukan dari approval aktif ini, bukan status order.
export const DEMO_APPROVALS: Approval[] = [
  {
    id: "demo-g1-01",
    order_id: "demo-order-01",
    gate: "G1",
    subject_id: "draft-01",
    revision: 1,
    active: true,
    summary: "Tindak lanjut 6 kasus kurang bukti (potensi 1.800 kg)",
    due_on: "2027-01-02",
  },
];

export const DEMO_LOTS: LotItem[] = lots.map(([lot, plot, farmer, weight, group, ready]) => ({
  id: "lot-" + lot.slice(1),
  lot_code: lot,
  plot_code: plot,
  farmer_code: farmer,
  weight_kg: weight,
  group,
  geo_status: checks[plot][2],
  ready_on: ready,
  evidence_status: group === "missing" ? "MISSING" : "COMPLETE",
  hold_reason: group === "missing" ? "Bukti asal belum lengkap" : checks[plot][7],
}));

export function getDemoPlotCheck(plotCode: string): PlotCheck {
  if (!Object.hasOwn(checks, plotCode)) throw new Error("Kode kebun tidak ditemukan.");
  const [deed, area, status, coverage, cover, loss, overlap, reason] =
    checks[plotCode as keyof typeof checks];
  return {
    plot_code: plotCode,
    deed_ha: deed,
    polygon_ha: area,
    status,
    coverage_pct: coverage,
    cover_2020_ha: cover,
    loss_after_2020_ha: loss,
    overlap_ha: overlap,
    hold_reason: reason,
    source: "Pemeriksaan B01 · raster sintetis Gayo",
    year: "2020–2023",
    synthetic: true,
  };
}

export function createDemoOrder(input: CreateOrderInput): Order {
  const created: Order = {
    ...input,
    id: `demo-order-0${demoOrders.length + 1}`,
    order_version: 1,
    status: input.budget_idr === null ? "WAITING_DATA" : "DRAFT",
  };
  demoOrders.unshift(created);
  return created;
}

export function listDemoOrders(): Order[] {
  return [...demoOrders];
}

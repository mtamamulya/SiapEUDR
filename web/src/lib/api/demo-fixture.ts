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
  name: "Pengurus Koperasi",
  role: "MANAGER",
  cooperative_name: "Koperasi Arabika Gayo (Simulasi)",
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

// Sampel lot sintetis untuk UI lokal (bukan hasil API/B01 final).
export const DEMO_LOTS: LotItem[] = [
  {
    id: "lot-001",
    lot_code: "L001",
    plot_code: "P001",
    farmer_code: "F001",
    weight_kg: 1200,
    group: "ready",
    geo_status: "CLEAR",
    evidence_status: "COMPLETE",
    ready_on: "2026-12-30",
    hold_reason: null,
  },
  {
    id: "lot-002",
    lot_code: "L002",
    plot_code: "P002",
    farmer_code: "F002",
    weight_kg: 3800,
    group: "ready",
    geo_status: "CLEAR",
    evidence_status: "COMPLETE",
    ready_on: "2026-12-31",
    hold_reason: null,
  },
  {
    id: "lot-003",
    lot_code: "L003",
    plot_code: "P003",
    farmer_code: "F003",
    weight_kg: 3500,
    group: "ready",
    geo_status: "CLEAR",
    evidence_status: "COMPLETE",
    ready_on: "2027-01-01",
    hold_reason: null,
  },
  {
    id: "lot-085",
    lot_code: "L085",
    plot_code: "P085",
    farmer_code: "F085",
    weight_kg: 250,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2027-01-01",
    hold_reason: "Bukti lokasi & foto kebun belum lengkap",
  },
  {
    id: "lot-086",
    lot_code: "L086",
    plot_code: "P086",
    farmer_code: "F086",
    weight_kg: 250,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2027-01-01",
    hold_reason: "Bukti panen belum diunggah",
  },
  {
    id: "lot-087",
    lot_code: "L087",
    plot_code: "P087",
    farmer_code: "F087",
    weight_kg: 250,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2026-12-31",
    hold_reason: "Bukti lokasi perlu diverifikasi ulang",
  },
  {
    id: "lot-088",
    lot_code: "L088",
    plot_code: "P088",
    farmer_code: "F088",
    weight_kg: 250,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2027-01-01",
    hold_reason: "Bukti pendukung belum lengkap",
  },
  {
    id: "lot-089",
    lot_code: "L089",
    plot_code: "P089",
    farmer_code: "F089",
    weight_kg: 400,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2027-01-02",
    hold_reason: "Menunggu konfirmasi bukti panen",
  },
  {
    id: "lot-090",
    lot_code: "L090",
    plot_code: "P090",
    farmer_code: "F090",
    weight_kg: 400,
    group: "missing",
    geo_status: "CLEAR",
    evidence_status: "MISSING",
    ready_on: "2027-01-02",
    hold_reason: "Menunggu konfirmasi titik kebun",
  },
  {
    id: "lot-091",
    lot_code: "L091",
    plot_code: "P091",
    farmer_code: "F091",
    weight_kg: 850,
    group: "held",
    geo_status: "REVIEW",
    evidence_status: "COMPLETE",
    ready_on: "2027-01-02",
    hold_reason: "Contoh lokal: terdeteksi irisan sinyal kehilangan tutupan setelah 2020",
  },
  {
    id: "lot-095",
    lot_code: "L095",
    plot_code: "P095",
    farmer_code: "F095",
    weight_kg: 850,
    group: "held",
    geo_status: "UNKNOWN",
    evidence_status: "COMPLETE",
    ready_on: "2027-01-02",
    hold_reason: "Contoh lokal: cakupan peta tidak penuh & luas surat (2,5 ha) perlu dicek",
  },
  {
    id: "lot-079",
    lot_code: "L079",
    plot_code: "P079",
    farmer_code: "F079",
    weight_kg: 2000,
    group: "allocated",
    geo_status: "CLEAR",
    evidence_status: "COMPLETE",
    ready_on: "2026-12-30",
    hold_reason: null,
  },
];

// Contoh detail pemeriksaan kebun (sintetis; sambungkan ke hasil B01 di B02).
export function getDemoPlotCheck(plotCode: string): PlotCheck {
  if (plotCode === "P095") {
    return {
      plot_code: "P095",
      deed_ha: 2.5,
      polygon_ha: 1.23,
      status: "UNKNOWN",
      coverage_pct: 60,
      cover_2020_ha: 0.74,
      loss_after_2020_ha: null,
      overlap_ha: null,
      hold_reason: "Contoh lokal: cakupan peta parsial; luas surat 2,5 ha berbeda dari poligon.",
      source: "Data sintetis lokal (menunggu integrasi B01/B02)",
      year: "2020 (simulasi)",
      synthetic: true,
    };
  }

  if (plotCode === "P091") {
    return {
      plot_code: "P091",
      deed_ha: 1.23,
      polygon_ha: 1.23,
      status: "REVIEW",
      coverage_pct: 100,
      cover_2020_ha: 0.4,
      loss_after_2020_ha: 0.15,
      overlap_ha: 0.08,
      hold_reason: "Contoh lokal: perlu tinjauan irisan tutupan 2020 dan kehilangan setelah 2020.",
      source: "Data sintetis lokal (menunggu integrasi B01/B02)",
      year: "2020 (simulasi)",
      synthetic: true,
    };
  }

  if (plotCode === "P094") {
    return {
      plot_code: "P094",
      deed_ha: 1.23,
      polygon_ha: null,
      status: "UNKNOWN",
      coverage_pct: null,
      cover_2020_ha: null,
      loss_after_2020_ha: null,
      overlap_ha: null,
      hold_reason: "Tertahan: tidak ada cakupan peta valid pada fixture sintetis P094.",
      source: null,
      year: null,
      synthetic: true,
    };
  }

  return {
    plot_code: plotCode,
    deed_ha: null,
    polygon_ha: null,
    status: "UNKNOWN",
    coverage_pct: null,
    cover_2020_ha: null,
    loss_after_2020_ha: null,
    overlap_ha: null,
    hold_reason: "Data pemeriksaan belum tersedia di fixture simulasi; status belum dapat dipastikan.",
    source: null,
    year: null,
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

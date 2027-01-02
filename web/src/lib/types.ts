export type Role = "MANAGER" | "FIELD";

export type OrderStatus =
  | "DRAFT"
  | "CHECKING"
  | "WAITING_DATA"
  | "READY"
  | "ALLOCATED"
  | "PUBLISHED"
  | "BLOCKED";

export type OrderPriority = "FAST" | "BALANCED" | "INCLUSIVE";

export type StockGroup = "ready" | "missing" | "held" | "allocated";

export type GeoCheckStatus = "CLEAR" | "REVIEW" | "UNKNOWN";

export interface UserMe {
  id: string;
  name: string;
  role: Role;
  cooperative_name: string;
  is_demo: boolean;
  /** Hanya di demo daring. Kosong saat memakai demo tanpa akun. */
  username?: string | null;
  account?: boolean;
}

export interface StockSummary {
  total: number;
  ready: number;
  missing: number;
  held: number;
  allocated: number;
}

export interface Order {
  id: string;
  buyer_alias: string;
  country: string;
  commodity: string;
  grade: string;
  target_kg: number;
  budget_idr: number | null;
  start_on: string;
  due_on: string;
  priority: OrderPriority;
  order_version: number;
  status: OrderStatus;
}

export interface CreateOrderInput {
  buyer_alias: string;
  country: string;
  commodity: string;
  grade: string;
  target_kg: number;
  budget_idr: number | null;
  start_on: string;
  due_on: string;
  priority: OrderPriority;
}

export interface Approval {
  id: string;
  order_id: string;
  gate: "G1" | "G2" | "G3";
  subject_id: string;
  revision: number;
  active: boolean;
  summary: string;
  due_on: string;
}

export interface LotItem {
  id: string;
  lot_code: string;
  plot_code: string;
  farmer_code: string;
  weight_kg: number;
  group: StockGroup;
  geo_status: GeoCheckStatus;
  evidence_status: "COMPLETE" | "MISSING" | "PENDING_REVIEW";
  ready_on: string;
  hold_reason: string | null;
}

export interface PlotCheck {
  plot_code: string;
  deed_ha: number | null;
  polygon_ha: number | null;
  status: GeoCheckStatus;
  coverage_pct: number | null;
  cover_2020_ha: number | null;
  loss_after_2020_ha: number | null;
  overlap_ha: number | null;
  hold_reason: string | null;
  source: string | null;
  year: string | null;
  synthetic: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

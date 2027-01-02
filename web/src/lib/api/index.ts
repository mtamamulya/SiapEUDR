import { AGENT_LAB, httpClient, LOCAL_LAB } from "@/lib/api/http-client";
import type {
  Approval,
  CreateOrderInput,
  LotItem,
  Order,
  PlotCheck,
  StockSummary,
  UserMe,
} from "@/lib/types";
import { ApiError } from "@/lib/types";
import type { OrderPlans, OrderSnapshot, Run } from "@/lib/api/team";
import type { TraceEvent } from "@/lib/trace";

export const USE_TEAM = process.env.NEXT_PUBLIC_TEAM_API === "true";
export const IS_DEMO_MODE = !USE_TEAM && process.env.NEXT_PUBLIC_DEMO_MODE === "true"
  && process.env.NEXT_PUBLIC_SYNTHETIC_LAB !== "true";
export const IS_SYNTHETIC = USE_TEAM ? process.env.NEXT_PUBLIC_TEAM_DEMO === "true" : IS_DEMO_MODE || LOCAL_LAB || AGENT_LAB;
export const USE_LOCAL_MAP = !USE_TEAM && IS_SYNTHETIC;
const server = () => import("./team");

async function loadDemoFixture() {
  return import("@/lib/api/demo-fixture");
}

export async function getMe(): Promise<UserMe> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.DEMO_USER;
  }
  if (USE_TEAM) return (await server()).teamMe();
  return httpClient.getMe();
}

export async function getStockSummary(): Promise<StockSummary> {
  if (IS_DEMO_MODE) {
    return (await import("./demo-session")).readDemo().stock;
  }
  if (USE_TEAM) return (await (await server()).teamInventory()).summary;
  return httpClient.getStockSummary();
}

export async function getLots(): Promise<LotItem[]> {
  if (IS_DEMO_MODE) {
    return (await import("./demo-session")).readDemo().lots;
  }
  if (USE_TEAM) return (await (await server()).teamInventory()).items;
  return httpClient.getLots();
}

export async function getPlotCheck(plotCode: string): Promise<PlotCheck> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.getDemoPlotCheck(plotCode);
  }
  if (USE_TEAM) return (await server()).teamPlot(plotCode);
  return httpClient.getPlotCheck(plotCode);
}

export async function getOrders(): Promise<Order[]> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    const order = (await import("./demo-session")).readDemo().order;
    return f.listDemoOrders().map((item) => item.id === order.id ? order : item);
  }
  if (USE_TEAM) return (await server()).teamOrders();
  return httpClient.getOrders();
}

export interface WaitingTask {
  id: string;
  farmer_code: string;
  status: "OPEN" | "PENDING_REVIEW";
}

export async function getTasks(): Promise<WaitingTask[]> {
  if (IS_DEMO_MODE) {
    const state = (await import("./demo-session")).readDemo();
    if (state.mode !== "ASSIGNED") return [];
    return state.lots
      .filter((lot) => lot.group === "missing" && lot.evidence_status !== "COMPLETE")
      .map((lot) => ({
        id: lot.id,
        farmer_code: lot.farmer_code,
        status: lot.evidence_status === "PENDING_REVIEW" ? "PENDING_REVIEW" : "OPEN",
      }));
  }
  if (USE_TEAM) {
    const tasks = await (await server()).teamTasks();
    return tasks
      .filter(
        (task): task is typeof task & { status: "OPEN" | "PENDING_REVIEW" } =>
          task.status === "OPEN" || task.status === "PENDING_REVIEW"
      )
      .map(({ id, farmer_code, status }) => ({ id, farmer_code, status }));
  }
  throw new ApiError(403, "Daftar tugas tersedia pada mode demo atau API tim.");
}

export async function getOrderDetail(orderId: string): Promise<OrderSnapshot> {
  if (USE_TEAM) return (await server()).teamOrderDetail(orderId);
  const order = (await getOrders()).find((item) => item.id === orderId);
  if (!order) throw new ApiError(404, "Pesanan tidak ditemukan.", "ORDER_NOT_FOUND");
  return {
    order,
    version: order.order_version,
    etag: `"${order.order_version}"`,
  };
}

export async function updateOrderTerms(
  orderId: string,
  changes: Partial<CreateOrderInput>,
  etag: string,
  idempotencyKey: string
): Promise<OrderSnapshot> {
  if (!USE_TEAM) {
    throw new ApiError(403, "Revisi syarat pesanan memerlukan koneksi API tim.");
  }
  return (await server()).teamUpdateOrderTerms(orderId, changes, etag, idempotencyKey);
}

export async function getOrderPlans(order: Order): Promise<OrderPlans | null> {
  if (!USE_TEAM) return null;
  return (await server()).teamOrderPlans(order.id);
}

export async function getOrderEvents(orderId: string): Promise<TraceEvent[] | null> {
  if (!USE_TEAM) return null;
  return (await server()).teamTrace(orderId);
}

export async function getOrderRun(order: Order): Promise<Run | null> {
  if (!USE_TEAM) return null;
  return (await server()).teamRun(order);
}

export async function recalculateOrder(order: Order, idempotencyKey: string): Promise<Run> {
  if (!USE_TEAM) {
    throw new ApiError(403, "Pemeriksaan ulang pesanan memerlukan koneksi API tim.");
  }
  return (await server()).runOrder(order, idempotencyKey);
}

export async function createOrder(
  input: CreateOrderInput,
  idempotencyKey: string
): Promise<Order> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.createDemoOrder(input);
  }
  if (input.budget_idr === null) {
    throw new ApiError(
      0,
      "Draf tanpa anggaran tidak dikirim: dukungan status WAITING_DATA perlu dikonfirmasi pada kontrak API server."
    );
  }
  if (USE_TEAM) return (await server()).teamCreate(input, idempotencyKey);
  return httpClient.createOrder(input, idempotencyKey);
}

export async function getActiveApprovals(): Promise<Approval[]> {
  if (IS_DEMO_MODE) {
    const active = (await import("./demo-session")).readDemo().approval;
    return active?.active ? [active] : [];
  }
  if (USE_TEAM) return (await server()).teamApprovals();
  return httpClient.getActiveApprovals();
}

export async function getInventory() {
  if (IS_DEMO_MODE) {
    const { lots, stock } = (await import("./demo-session")).readDemo();
    return { items: lots, summary: stock };
  }
  if (USE_TEAM) return (await server()).teamInventory();
  return httpClient.getInventory();
}

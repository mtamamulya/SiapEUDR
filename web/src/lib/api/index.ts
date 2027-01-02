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

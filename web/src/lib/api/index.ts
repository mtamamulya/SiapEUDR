import { httpClient, LOCAL_LAB } from "@/lib/api/http-client";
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

export const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true"
  && process.env.NEXT_PUBLIC_SYNTHETIC_LAB !== "true";
export const IS_SYNTHETIC = IS_DEMO_MODE || LOCAL_LAB;

async function loadDemoFixture() {
  return import("@/lib/api/demo-fixture");
}

export async function getMe(): Promise<UserMe> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.DEMO_USER;
  }
  return httpClient.getMe();
}

export async function getStockSummary(): Promise<StockSummary> {
  if (IS_DEMO_MODE) {
    return (await import("./demo-session")).readDemo().stock;
  }
  return httpClient.getStockSummary();
}

export async function getLots(): Promise<LotItem[]> {
  if (IS_DEMO_MODE) {
    return (await import("./demo-session")).readDemo().lots;
  }
  return httpClient.getLots();
}

export async function getPlotCheck(plotCode: string): Promise<PlotCheck> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.getDemoPlotCheck(plotCode);
  }
  return httpClient.getPlotCheck(plotCode);
}

export async function getOrders(): Promise<Order[]> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    const order = (await import("./demo-session")).readDemo().order;
    return f.listDemoOrders().map((item) => item.id === order.id ? order : item);
  }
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
  return httpClient.createOrder(input, idempotencyKey);
}

export async function getActiveApprovals(): Promise<Approval[]> {
  if (IS_DEMO_MODE) {
    const active = (await import("./demo-session")).readDemo().approval;
    return active?.active ? [active] : [];
  }
  return httpClient.getActiveApprovals();
}

export async function getInventory() {
  if (IS_DEMO_MODE) {
    const { lots, stock } = (await import("./demo-session")).readDemo();
    return { items: lots, summary: stock };
  }
  return httpClient.getInventory();
}

import { httpClient } from "@/lib/api/http-client";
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

export const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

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
    const f = await loadDemoFixture();
    return f.DEMO_STOCK_SUMMARY;
  }
  return httpClient.getStockSummary();
}

export async function getLots(): Promise<LotItem[]> {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return f.DEMO_LOTS;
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
    return f.listDemoOrders();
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
    const f = await loadDemoFixture();
    return f.DEMO_APPROVALS.filter((a) => a.active);
  }
  return httpClient.getActiveApprovals();
}

export async function getInventory() {
  if (IS_DEMO_MODE) {
    const f = await loadDemoFixture();
    return { items: f.DEMO_LOTS, summary: f.DEMO_STOCK_SUMMARY };
  }
  return httpClient.getInventory();
}

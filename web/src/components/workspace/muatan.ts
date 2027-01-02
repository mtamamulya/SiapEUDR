import { getActiveApprovals, getInventory, getLots, getOrders } from "@/lib/api";
import type { Approval, LotItem, Order, StockSummary } from "@/lib/types";
import { readAgent } from "@/lib/api/agent";
import { AGENT_LAB } from "@/lib/api/http-client";

// Pemuat data halaman. Dikumpulkan di sini agar bisa diambil sebelum halamannya dibuka.
type ViewData = { summary: StockSummary; items: LotItem[]; orders: Order[]; approvals: Approval[] };
export async function loadOverview(): Promise<ViewData> {
  const [inventory, orders, approvals] = await Promise.all([getInventory(), getOrders(), getActiveApprovals()]);
  return { ...inventory, orders, approvals };
}

export async function loadOrders() {
  const [orders, lots, approvals] = await Promise.all([
    getOrders(),
    getLots().catch(() => null),
    getActiveApprovals().catch(() => null),
  ]);
  return { orders, lots, approvals };
}

const loadAgent = () => readAgent();
export const HALAMAN = [...(AGENT_LAB ? [loadAgent] : []), loadOverview, getInventory, loadOrders];

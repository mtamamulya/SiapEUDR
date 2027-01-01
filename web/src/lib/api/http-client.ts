import {
  ApiError,
  type Approval,
  type CreateOrderInput,
  type LotItem,
  type Order,
  type PlotCheck,
  type StockSummary,
  type UserMe,
} from "@/lib/types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError(
      503,
      "URL API belum diatur (NEXT_PUBLIC_API_URL). Mode rilis tidak boleh memakai data tiruan."
    );
  }

  const res = await fetch(`${API_BASE_URL}/v1${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const message =
      body?.detail ?? body?.message ?? `Permintaan gagal (${res.status}).`;
    throw new ApiError(res.status, message, body?.code);
  }

  return res.json() as Promise<T>;
}

export const httpClient = {
  getMe: () => request<UserMe>("/me"),
  getInventory: () => request<{ summary: StockSummary; items: LotItem[] }>("/lots"),
  getStockSummary: async () => {
    const res = await request<{ summary: StockSummary }>("/lots");
    return res.summary;
  },
  getLots: async () => {
    const res = await request<{ items: LotItem[] }>("/lots");
    return res.items;
  },
  getPlotCheck: (plotCode: string) =>
    request<PlotCheck>(`/plots/${encodeURIComponent(plotCode)}/checks`),
  getOrders: () => request<Order[]>("/orders"),
  createOrder: (input: CreateOrderInput, idempotencyKey: string) =>
    request<Order>("/orders", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    }),
  getActiveApprovals: () => request<Approval[]>("/approvals?active=true"),
};

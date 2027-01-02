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
// Demo daring memakai origin yang sama dengan halaman. Alamat API harus kosong.
export const ONLINE_LAB = process.env.NEXT_PUBLIC_ONLINE_LAB === "true" && API_BASE_URL === "";
export const AGENT_LAB = process.env.NEXT_PUBLIC_AGENT_LAB === "true"
  && (ONLINE_LAB || API_BASE_URL === "http://127.0.0.1:8041")
  && process.env.NEXT_PUBLIC_TEAM_API !== "true"
  && process.env.NEXT_PUBLIC_SYNTHETIC_LAB !== "true"
  && process.env.NEXT_PUBLIC_DEMO_MODE !== "true";
export const LOCAL_LAB = process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true"
  && API_BASE_URL === "http://127.0.0.1:8033";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!AGENT_LAB && (process.env.NEXT_PUBLIC_AGENT_LAB === "true" || API_BASE_URL === "http://127.0.0.1:8041")) {
    throw new ApiError(403, "Gunakan hanya konfigurasi agen lokal.");
  }
  if (process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true" &&
      (!LOCAL_LAB || process.env.NEXT_PUBLIC_DEMO_MODE === "true")) {
    throw new ApiError(503, "Periksa konfigurasi simulasi. Pilih satu mode dan URL lab lokal.");
  }
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "true" || (!LOCAL_LAB && API_BASE_URL === "http://127.0.0.1:8033")) {
    throw new ApiError(403, "Mode data dan alamat API tidak sesuai.");
  }
  if (!API_BASE_URL && !(AGENT_LAB && ONLINE_LAB)) {
    throw new ApiError(
      503,
      "URL API belum diatur (NEXT_PUBLIC_API_URL). Mode rilis tidak boleh memakai data tiruan."
    );
  }

  if ((LOCAL_LAB || AGENT_LAB) && (init?.method ?? "GET") !== "GET") {
    throw new ApiError(403, "Pratinjau laboratorium hanya membaca data sintetis.");
  }
  const res = await fetch(`${API_BASE_URL}/v1${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    redirect: "error",
  });

  const isSynthetic = res.headers.get("x-siapeudr-data") === "synthetic";
  // The Node QA probes assert this header themselves on ephemeral loopback servers.
  if (!LOCAL_LAB && !AGENT_LAB && typeof window !== "undefined" && isSynthetic) {
    throw new ApiError(503, "Respons sintetis ditolak di luar lab.");
  }
  if ((LOCAL_LAB || AGENT_LAB) && !isSynthetic) {
    throw new ApiError(503, "Identitas layanan sintetis belum sesuai.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const message =
      body?.detail ?? body?.message ?? `Permintaan gagal (${res.status}).`;
    throw new ApiError(res.status, message, body?.code);
  }

  return res.json() as Promise<T>;
}

export const httpClient = {
  readLabTrace: (id: string) => {
    if (!LOCAL_LAB || !/^[a-f0-9]{32}$/.test(id)) throw new ApiError(403, "Di luar sesi uji.");
    return request<unknown>(`/orders/${id}/events?after_seq=0`);
  },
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

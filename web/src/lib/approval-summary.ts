import type { Approval, Order } from "./types";

// Tampilkan kebutuhan stok dan draf G1 untuk pesanan yang sama.
// C02 belum menyediakan order_version pada approval. Hasil hanya untuk dibaca.
export function approvalSummary(orders: Order[], approvals: Approval[]) {
  const pending = approvals.filter((item) => item.active === true && item.gate === "G1");
  for (const order of orders) {
    const matches = pending.filter((item) => item.order_id === order.id);
    if (matches.length === 1) return { activeOrder: order, activeG1: matches[0], unresolved: false };
  }
  return { activeOrder: orders[0] ?? null, activeG1: null, unresolved: pending.length > 0 };
}

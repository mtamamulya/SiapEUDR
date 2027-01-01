// C03 khusus simulasi sintetis. Tidak mengotorisasi permintaan ke server.
import type { Approval, LotItem, Order, Role, StockSummary } from "../types";

export type TaskState = {
  mode: "CONTACT" | "FIELD" | "BLOCKED" | "CONTACT_DONE" | "ASSIGNED";
  order: Order;
  approval: Approval | null;
  lots: LotItem[];
  stock: StockSummary;
  replies: Record<string, { text: string; hasProof: boolean; needsLocation: boolean }>;
  events: string[];
};
type Decision = {
  type: "APPROVE" | "REJECT";
  approval: Approval;
  orderVersion: number;
  reason?: string;
};
type Action = Decision
  | { type: "REPLY"; code: string; text: string; hasProof: boolean; locationConfirmed?: boolean }
  | { type: "ACCEPT" | "RETURN"; code: string }
  | { type: "CONFLICT" };
export const FIELD_ID = "demo-field-01";
export const MANAGER_ID = "demo-manager-01";
export const replyExample = "Titik kemarin tempat jemur, kebun saya di seberang sungai.";

// Satu tenggat bersama. Urutan contoh mengikuti planner.prioritize_evidence.
export function caseList(lots: LotItem[]) {
  return lots.filter((lot) => lot.group === "missing")
    .sort((a, b) => b.weight_kg - a.weight_kg || a.farmer_code.localeCompare(b.farmer_code));
}

export function initialDemo(order: Order, approval: Approval, lots: LotItem[], stock: StockSummary): TaskState {
  if (!approval.active || approval.gate !== "G1" || approval.order_id !== order.id) {
    throw new Error("Draf G1 aktif tidak tersedia.");
  }
  return {
    mode: "CONTACT", order, approval, lots, stock, replies: {},
    events: ["Usulan kontak menunggu keputusan pengurus."],
  };
}

export function demoStep(s: TaskState, who: { role: Role; id: string }, a: Action): TaskState {
  const manager = who.role === "MANAGER" && who.id === MANAGER_ID;
  const next = (changes: Partial<TaskState>, message: string): TaskState => ({
    ...s, ...changes, events: [...s.events, message],
  });
  const pending = s.approval;
  if (a.type === "CONFLICT" && manager && pending) {
    return next({ approval: null, mode: "BLOCKED", order: { ...s.order, order_version: s.order.order_version + 1 } },
      "Konflik 409 simulasi. Izin lama dinonaktifkan. Perlu perhitungan baru.");
  }
  if (a.type === "REJECT" || a.type === "APPROVE") {
    if (!manager || !pending?.active || !a.approval.active || a.approval.gate !== "G1" ||
        a.orderVersion !== s.order.order_version || pending.order_id !== a.approval.order_id ||
        pending.id !== a.approval.id || pending.revision !== a.approval.revision ||
        pending.subject_id !== a.approval.subject_id || (s.mode !== "CONTACT" && s.mode !== "FIELD")) return s;
    if (a.type === "REJECT") {
      if (!a.reason?.trim()) return s;
      if (s.mode === "FIELD") return next({ mode: "BLOCKED", approval: null }, "Penugasan ditolak. Tidak ada tugas aktif.");
      return next({
        mode: "FIELD",
        approval: { ...pending, id: "demo-g1-02", subject_id: "draft-02", revision: pending.revision + 1,
          summary: "Satu tugas lapangan untuk enam kasus" },
      }, "Kontak ditolak. Draf penugasan menunggu G1 baru.");
    }
    return s.mode === "CONTACT"
      ? next({ mode: "CONTACT_DONE", approval: null }, "Kontak disimulasikan. Tidak ada pesan keluar.")
      : next({ mode: "ASSIGNED", approval: null }, "Satu tugas simulasi aktif untuk enam kasus.");
  }
  if (s.mode !== "ASSIGNED" || !("code" in a)) return s;
  const lot = s.lots.find((item) => item.lot_code === a.code && item.group === "missing");
  if (!lot) return s;
  const patchLot = (changes: Partial<LotItem>) =>
    s.lots.map((item) => item.id === lot.id ? { ...item, ...changes } : item);
  if (a.type === "REPLY") {
    if (who.role !== "FIELD" || who.id !== FIELD_ID || !a.text.trim() || a.text.length > 800 ||
        lot.evidence_status !== "MISSING") return s;
    // Hanya petunjuk contoh R06. Analisis sebenarnya dilakukan di server.
    const needsLocation = /\b(?:jemur|penjemuran)\b/i.test(a.text) ||
      (s.replies[a.code]?.needsLocation === true && !(a.locationConfirmed && a.hasProof));
    const pendingProof = a.hasProof && !needsLocation;
    return next({
      replies: { ...s.replies, [a.code]: { text: a.text.trim(), hasProof: a.hasProof, needsLocation } },
      lots: patchLot({ evidence_status: pendingProof ? "PENDING_REVIEW" : "MISSING" }),
    }, a.code + (needsLocation ? " · Konfirmasi titik kebun." : pendingProof ? " · Menunggu tinjauan." : " · Bukti diperlukan."));
  }
  if (!manager || lot.evidence_status !== "PENDING_REVIEW" || !s.replies[a.code]?.hasProof) return s;
  if (a.type === "RETURN") return next({ lots: patchLot({ evidence_status: "MISSING" }) }, a.code + " · Lengkapi kembali bukti.");
  if (a.type !== "ACCEPT" || lot.geo_status !== "CLEAR") return s;
  return next({
    lots: patchLot({ group: "ready", evidence_status: "COMPLETE", hold_reason: null }),
    stock: { ...s.stock, ready: s.stock.ready + lot.weight_kg, missing: s.stock.missing - lot.weight_kg },
  }, a.code + " · Bukti diterima oleh pengurus.");
}

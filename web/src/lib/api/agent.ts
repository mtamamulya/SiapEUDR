import { AGENT_LAB } from "./http-client";
import { parseTrace, type TraceEvent } from "@/lib/trace";
import type { Order, StockSummary, OrderPriority } from "@/lib/types";

export type Draft = Record<"buyer_alias" | "country" | "commodity" | "grade" | "quantity" | "budget" |
  "start_on" | "due_on" | "priority", string>;
export type Instruction = { values: Draft; missing: (keyof Draft)[] };
export type Command = {
  action: "CONFIRM" | "APPROVE" | "REJECT" | "REQUEST_RESERVE" | "SUBMIT" | "ACCEPT" | "RETURN" | "PREVIEW" | "INSPECT";
  reply?: string;
  values?: Draft;
  reason?: string;
  lots?: string[];
};
type Plan = {
  strategies: OrderPriority[];
  reasons: string[];
  cost_idr: number;
  farmer_count: number;
  kg: number;
  ready_on: string;
  lot_ids: string[];
};
export interface Snapshot {
  token: string;
  order: Order;
  inventory: StockSummary;
  example: string;
  available: number;
  events: TraceEvent[];
  stage: "WAIT_G1" | "WAITING_DATA" | "WAIT_G2" | "WAIT_CONFIRM_DATE" | "ALLOCATED" | "WAIT_G3" | "PRIVATE" | "PUBLISHED" | "BLOCKED";
  action: "FIELD_TASK" | "SIMULATED_CONTACT_BATCH" | null;
  clarification: {lot: string; action: string; summary: string; question: string; flag_old_pin: boolean} | null;
  gate: { gate: "G1" | "G2" | "G3" | "CONFIRM_DATE"; revision: number; mode?: "CONTACT" | "FIELD" } | null;
  cases: {farmer_id: string; lot_ids: string[]; potential_kg: number; due_on: string}[];
  proofs: Record<string, "PENDING_REVIEW" | "ACCEPT" | "REJECT">;
  plans: Plan[];
  selected: Plan | null;
  reserve_date: string | null;
  delta: {lot_masuk: string[]; lot_keluar: string[]; selisih_petani: number; selisih_biaya_idr: number} | null;
  package: {revision: number; files: Record<string, {bytes: number; sha256: string}>; plots: number} | null;
}

const base = "http://127.0.0.1:8041/lab/";
async function request<T>(path: string, body?: object): Promise<T> {
  if (!AGENT_LAB || window.location.origin !== "http://127.0.0.1:3041") throw Error("Gunakan lab agen lokal.");
  const response = await fetch(base + path, {
    credentials: "omit", cache: "no-store", redirect: "error",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (response.headers.get("x-siapeudr-data") !== "synthetic") throw Error("Identitas lab tidak sesuai.");
  const data = await response.json();
  if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : "Periksa masukan dan tahap aktif.");
  return data;
}
export const parseDraft = (text: string) => request<Instruction>("parse", {text});
export async function readAgent(command?: Command & {token: string}) {
  const data = await request<Snapshot>(command ? "act" : "state", command);
  return {...data, events: parseTrace(data.events)};
}
export function fileURL(order: Order, name: string) {
  return base + "files/" + encodeURIComponent(order.id) + "/" + encodeURIComponent(name);
}

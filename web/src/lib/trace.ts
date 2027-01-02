export interface TraceEvent {
  seq: number;
  tool: string;
  result_code: string;
  duration_ms: number;
  summary: string;
  next_action: string;
  created_at: string | null;
}

const ACTIVE_POLL_STATES = new Set(["CHECKING", "RUNNING", "IN_PROGRESS"]);
const PAUSED_POLL_STATES = new Set([
  "DRAFT",
  "WAITING_DATA",
  "WAIT_G1",
  "WAIT_G2",
  "WAIT_G3",
  "WAITING_REPLIES",
  "READY",
  "ALLOCATED",
  "PUBLISHED",
  "BLOCKED",
]);

/** Hanya polling tiap 2 detik ketika run/pesanan benar-benar sedang berjalan aktif. */
export function shouldPollEvents(
  orderStatus?: string | null,
  runStage?: string | null
): boolean {
  const stage = runStage?.toUpperCase() ?? "";
  const status = orderStatus?.toUpperCase() ?? "";
  if (stage && PAUSED_POLL_STATES.has(stage)) return false;
  if (status && PAUSED_POLL_STATES.has(status)) return false;
  return ACTIVE_POLL_STATES.has(stage) || ACTIVE_POLL_STATES.has(status);
}

export function formatEventTime(iso: string | null | undefined): string {
  if (!iso || typeof iso !== "string") return "Belum tersedia";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Belum tersedia";
  return (
    new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(parsed) + " WIB"
  );
}

/**
 * Validasi daftar event server dari `GET /orders/{o}/events?after_seq=...`.
 * Aman terhadap jeda `seq`, event tidak mulai dari 1, maupun duplikasi hasil polling.
 */
export function parseTrace(value: unknown): TraceEvent[] {
  if (!Array.isArray(value)) throw new Error("Daftar peristiwa diperlukan.");
  const bySeq = new Map<number, TraceEvent>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Jejak tidak lengkap.");
    }
    const e = raw as Record<string, unknown>;
    if (
      typeof e.seq !== "number" ||
      !Number.isSafeInteger(e.seq) ||
      e.seq < 1 ||
      typeof e.duration_ms !== "number" ||
      !Number.isSafeInteger(e.duration_ms) ||
      e.duration_ms < 0 ||
      [e.tool, e.result_code, e.summary, e.next_action].some(
        (s) => typeof s !== "string"
      )
    ) {
      throw new Error("Jejak tidak lengkap.");
    }
    const createdAt =
      typeof e.created_at === "string" && e.created_at.trim()
        ? e.created_at
        : null;
    bySeq.set(e.seq, {
      seq: e.seq,
      tool: e.tool as string,
      result_code: e.result_code as string,
      duration_ms: e.duration_ms,
      summary: e.summary as string,
      next_action: e.next_action as string,
      created_at: createdAt,
    });
  }
  return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
}

export function mergeTraceEvents(
  existing: TraceEvent[],
  incoming: TraceEvent[]
): TraceEvent[] {
  const bySeq = new Map<number, TraceEvent>();
  for (const item of existing) bySeq.set(item.seq, item);
  for (const item of incoming) bySeq.set(item.seq, item);
  return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
}

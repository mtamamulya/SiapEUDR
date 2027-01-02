export interface TraceEvent {
  seq: number;
  tool: string;
  result_code: string;
  duration_ms: number;
  summary: string;
  next_action: string;
  /** Alasan singkat Gemini saat memilih langkah ini. Kosong untuk aturan lokal. */
  reason?: string;
  model?: string;
}

// Bentuk daftar ini khusus fixture A05 dan laboratorium lokal.
export function parseTrace(value: unknown): TraceEvent[] {
  if (!Array.isArray(value)) throw new Error("Daftar peristiwa diperlukan.");
  return value.map((e,index) => {
    if (!e || e.seq !== index+1 || !Number.isSafeInteger(e.duration_ms) || e.duration_ms < 0
      || [e.tool, e.result_code, e.summary, e.next_action].some((s) => typeof s !== "string")) {
      throw new Error("Jejak tidak lengkap.");
    }
    const {seq, tool, duration_ms, result_code, summary, next_action, reason, model} = e;
    return {seq, tool, duration_ms, result_code, summary, next_action,
      ...(typeof reason === "string" && typeof model === "string" ? {reason, model} : {})};
  });
}

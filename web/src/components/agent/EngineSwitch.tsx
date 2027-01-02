import type { Engine, Snapshot } from "@/lib/api/agent";

export function EngineSwitch({data, engine, choose, busy, label}: {
  data: Snapshot; engine: Engine; choose: (value: Engine) => void; busy: boolean; label: string;
}) {
  return <div className="a-engine" role="group" aria-label={label}>
    <button type="button" disabled={busy || !data.gemini_model} aria-pressed={engine === "gemini"} onClick={() => choose("gemini")}>
      Gemini
    </button>
    <button type="button" disabled={busy} aria-pressed={engine === "local"} onClick={() => choose("local")}>Aturan lokal</button>
  </div>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { parseDraft, type Draft, type Instruction, type Command, type Engine, type Snapshot } from "@/lib/api/agent";

const labels: Record<keyof Draft, string> = {
  buyer_alias: "Alias pembeli", country: "Kode negara", commodity: "Komoditas", grade: "Mutu",
  quantity: "Jumlah (kg / ton)", budget: "Anggaran (Rp)", start_on: "Mulai", due_on: "Tenggat", priority: "Prioritas",
};

export function Composer({data, busy, run, start, engine, choose, reading, setReading}: {
  engine: Engine; choose: (value: Engine) => void; reading: boolean; setReading: (value: boolean) => void;
  data: Snapshot; busy: boolean; run: (c: Command) => void; start: boolean;
}) {
  const [text, setText] = useState(data.example);
  const [draft, setDraft] = useState<Instruction>();
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (start) input.current?.focus();
  }, [start]);
  async function read() {
    setReading(true);
    setError("");
    try {
      setDraft(await parseDraft(text, engine));
      dialog.current?.showModal();
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Instruksi belum terbaca. Coba lagi.");
    }
    finally { setReading(false); }
  }
  return <section className="g-panel a-compose" id="instruksi" aria-labelledby="a-title">
    <header className="g-flex">
      <h2 id="a-title"><Sparkles size={20} aria-hidden />Instruksi pesanan</h2>
      <button className="g-link" disabled={reading} onClick={() => {
        setText(text === data.example ? "" : data.example);
        input.current?.focus();
      }}>{text === data.example ? "Kosongkan" : "Isi contoh"}</button>
    </header>
    <div className="a-engine" role="group" aria-label="Pembaca instruksi dan balasan petani">
      <button disabled={busy || !data.gemini_model} aria-pressed={engine === "gemini"} onClick={() => choose("gemini")}>
        Gemini
      </button>
      <button disabled={busy} aria-pressed={engine === "local"} onClick={() => choose("local")}>Aturan lokal</button>
    </div>
    <p className="a-source">{!data.gemini_model ? "Gemini belum dikonfigurasi. Muat ulang setelah server siap." :
      engine === "gemini" ? "Instruksi dan balasan yang kamu minta periksa dikirim ke Google. Gunakan teks sintetis saja." :
      "Instruksi dan balasan diperiksa di komputer ini."}</p>
    <textarea ref={input} aria-label="Instruksi pesanan sintetis" maxLength={900} value={text} disabled={reading}
      onChange={event => setText(event.target.value)} placeholder="Misalnya, siapkan 10 ton Arabika mutu A untuk DE-01 di Jerman…" />
    <div className="g-flex"><span>{engine === "gemini" ? data.gemini_model : "Pembaca lokal"}</span>
      <button className="g-btn g-primary" onClick={read} disabled={!text.trim() || busy || (engine === "gemini" && !data.gemini_model)}>
        {reading ? "Membaca…" : "Baca instruksi"}<ArrowRight aria-hidden />
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    <dialog className="a-dialog" ref={dialog} aria-labelledby="a-review">
      {draft && <form onSubmit={e => {
        e.preventDefault();
        dialog.current?.close();
        run({action: "CONFIRM", values: draft.values});
      }}>
        <header className="g-flex"><h2 id="a-review">Tinjau draf pesanan</h2>
          <button type="button" className="g-icon" aria-label="Tutup draf" onClick={() => dialog.current?.close()}><X size={18} /></button>
        </header>
        <p className="a-source">{draft.model ?? "Aturan lokal"} · {draft.duration_ms} ms
          {draft.engine === "gemini" && " · " + draft.attempts + " percobaan"}</p>
        {draft.missing.length ? <div className="a-error">Perlu klarifikasi
          <ul>{draft.questions.map(q => <li key={q}>{q}</li>)}</ul>
        </div> : <p>Periksa hasil pembacaan sebelum agen memeriksa stok dan peta.</p>}
        <div className="a-fields">
          {(Object.keys(labels) as (keyof Draft)[]).map(key => {
            const props = {required: true, value: draft.values[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
              setDraft({...draft, values: {...draft.values, [key]: e.target.value}})};
            return <label key={key}>{labels[key]} {draft.missing.includes(key) && <em>· periksa</em>}
              {key === "priority" ? <select {...props}><option value="">Pilih prioritas</option>
                <option value="INCLUSIVE">Petani terbanyak</option><option value="FAST">Paling cepat</option>
                <option value="BALANCED">Seimbang</option>
              </select> : <input {...props} maxLength={50} type={key.endsWith("_on") ? "date" : "text"} />}
            </label>;
          })}
        </div>
        <p>Lab hanya menjalankan contoh DE-01 lengkap. Konfirmasi akan mengganti simulasi aktif dan memulai lagi dari pemeriksaan stok.</p>
        <div className="a-actions">
          <button className="g-btn g-primary" disabled={busy}>Konfirmasi &amp; periksa stok</button>
          <button className="g-btn" type="button" onClick={() => dialog.current?.close()}>Batal</button>
        </div>
      </form>}
    </dialog>
  </section>;
}

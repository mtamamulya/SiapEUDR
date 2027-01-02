"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Check, ChevronDown, ClipboardList, FileCheck2, FileText,
  GitBranch, LoaderCircle, MapPinned, PackageSearch, RefreshCw, Sparkles, Sprout, Workflow } from "@/components/ikon";
import { lastAgent, readAgent, type Command, type Engine, type Snapshot } from "@/lib/api/agent";
import { ONLINE_LAB } from "@/lib/api/http-client";
import { formatDateId, formatKg } from "@/lib/format";
import { quantity, destination, coffee } from "@/components/overview/shared";
import { Composer } from "./Composer";
import { FollowUps } from "./FollowUps";
import { Recommendation } from "./Recommendation";
import { Loading } from "@/components/workspace/Common";

const tools = {
  get_inventory: ["Memeriksa stok", PackageSearch],
  check_documents: ["Meninjau bukti asal", FileCheck2],
  inspect_reply: ["Menafsirkan balasan petani", MapPinned],
  check_forest_overlap: ["Memeriksa peta kebun", MapPinned],
  draft_recovery: ["Menyusun tindak lanjut", GitBranch],
  propose_contact: ["Mengusulkan kontak petani", GitBranch],
  propose_field_visit: ["Mengusulkan kunjungan petugas", GitBranch],
  ask_manager: ["Meminta arahan pengurus", ClipboardList],
  optimize_order: ["Menghitung kombinasi lot", Workflow],
  preview_package: ["Menyiapkan berkas", FileText],
  compare_plans: ["Membandingkan rencana", GitBranch],
  FIELD_TASK: ["Membuat tugas lapangan", ClipboardList],
  SIMULATED_CONTACT_BATCH: ["Menyimulasikan kontak", ClipboardList],
  resume: ["Melanjutkan pemeriksaan", RefreshCw],
  G1: ["Keputusan tindak lanjut", ClipboardList],
  G2: ["Keputusan alokasi", ClipboardList],
  CONFIRM_DATE: ["Konfirmasi tenggat", CalendarDays],
  G3: ["Keputusan penerbitan", FileCheck2],
} as const;

function Timeline({data}: {data: Snapshot}) {
  const [all, setAll] = useState(false);
  const events = data.events;
  const results: Record<string, string> = {APPROVE: "Disetujui pengurus.", REJECT: "Ditolak pengurus.",
    REQUEST_RESERVE: "Pengurus meminta cadangan satu hari."};
  return <section className="g-panel a-timeline" id="aktivitas" aria-label="Aktivitas agen">
    <header className="g-flex"><h2>Aktivitas agen</h2><span>{events.length} langkah</span></header>
    {events.length > 4 && <button className="g-link" onClick={() => setAll(!all)}>
      {all ? "Tampilkan empat terakhir" : "Lihat " + (events.length - 4) + " langkah sebelumnya"}
    </button>}
    <ol>{(all ? events : events.slice(-4)).map((event) => {
      const [name, Icon] = tools[event.tool as keyof typeof tools] ?? [event.tool, Workflow];
      const current = event.seq === events.length && Boolean(data.gate);
      return <li key={event.seq} className={current ? "is-active" : ""}>
        <span><Icon size={17} aria-hidden /></span>
        <details>
          <summary><strong>{name}</strong><ChevronDown size={15} aria-hidden />
            <span>{results[event.result_code] ?? event.summary.replace(/\b(\d+) kg/g, (_, kg) => formatKg(Number(kg)))}</span>
            {event.reason && <em className="a-why"><Sparkles size={13} aria-hidden /><b>Dipilih Gemini.</b> {event.reason}</em>}
          </summary>
          <div>Langkah {event.seq} · {event.duration_ms} ms<br /><code>{event.tool} · {event.result_code}</code>
            <br />Berikutnya · <code>{event.next_action}</code>
            {event.model && <><br />Model · <code>{event.model}</code></>}</div>
        </details>
      </li>;
    })}</ol>
  </section>;
}

function OrderSummary({data}: {data: Snapshot}) {
  const {order, stage} = data;
  const allocated = order.status === "ALLOCATED" || order.status === "PUBLISHED";
  const ready = allocated ? order.target_kg : data.available;
  const progress = Math.min(100, Math.floor(ready * 100 / order.target_kg));
  const step = allocated ? stage === "PUBLISHED" ? 3 : 2 : data.action ? 1 : 0;
  return <>
    <div className="a-land">
      <div className="a-destination"><i className="g-flag" aria-hidden />{order.buyer_alias} · {destination(order.country)}
        <span>{coffee(order)}</span></div>
      <div className="a-kilos"><strong>{quantity(ready)}</strong> / {formatKg(order.target_kg)}</div>
      <div className="a-meter"><progress aria-label="Pemenuhan pesanan" value={progress} max={100} />{progress}%</div>
      <div className="a-date"><b>{allocated ? "Teralokasi" : progress === 100 ? "Stok cukup" : "Kurang " + formatKg(order.target_kg - ready)}</b>
        <CalendarDays size={15} aria-hidden />{formatDateId(order.due_on)}</div>
    </div>
    <ol className="a-steps" aria-label="Tahap persetujuan">
      {["Tindak lanjut", "Alokasi", "Penerbitan"].map((title, index) =>
        <li className={index < step ? "is-done" : ""} key={title} aria-current={index === step ? "step" : undefined}>
          <b>{index < step ? <Check size={16} aria-label="Disetujui" /> : "G" + (index + 1)}</b>{title}
        </li>)}
    </ol>
  </>;
}

export function AgentWorkspace({tasks = false}: {tasks?: boolean}) {
  const [data, setData] = useState<Snapshot | undefined>(lastAgent);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [reading, setReading] = useState(false);
  const [choice, choose] = useState<Engine>();
  const engine = choice ?? (data?.gemini_model ? "gemini" : "local");
  const locked = working || reading || Boolean(data?.inspecting || data?.paused);
  const newOrder = useSearchParams().get("baru") === "1";
  useEffect(() => {
    let active = true;
    readAgent().then(s => { if (active) setData(s); }).catch(() => {
      if (active) setError(ONLINE_LAB ? "Sesi agen belum dapat dibaca. Izinkan cookie lalu muat ulang halaman."
        : "Sesi agen belum dapat dibaca. Periksa layanan lokal di port 8041.");
    });
    return () => { active = false; };
  }, []);
  async function run(command?: Command) {
    if (working || (!data && command)) return;
    setWorking(true);
    setThinking(command?.engine === "gemini" && (command.action === "CONFIRM" || command.action === "REJECT"));
    setError("");
    try {
      const next = await readAgent(data && command ? {...command, token: data.token} : undefined);
      setData(next);
      window.dispatchEvent(new Event("siapeudr:changed"));
      if (command?.action === "CONFIRM") window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Koneksi terputus. Muat ulang untuk memeriksa hasil.");
    } finally { setWorking(false); setThinking(false); }
  }
  const status = data?.paused ? "Agen dijeda" : data?.inspecting ? "Agen sedang bekerja" :
    data?.gate ? data.gate.gate === "CONFIRM_DATE" ? "Konfirmasi tenggat" : "Menunggu " + data.gate.gate
    : data?.stage === "WAITING_DATA" ? Object.values(data.proofs).includes("PENDING_REVIEW") ? "Perlu validasi" : "Menunggu bukti"
    : data?.stage === "PUBLISHED" ? "Paket terbit"
    : data?.stage === "ALLOCATED" ? "Lot teralokasi" : data?.stage === "PRIVATE" ? "Paket privat" : "Perlu arahan";
  return <div className="a-work">
    <header className="g-heading">
      <div><h1>{tasks ? "Tugas pengurus" : "Asisten AI"}</h1>
        <p><Sprout size={18} aria-hidden />Koperasi Arabika Gayo <span>·</span> Lab sintetis</p></div>
      <div className="a-state" role="status">
        {working ? <><LoaderCircle className="a-spin" size={16} /> {thinking ? "Gemini menyusun rencana…" : "Memproses…"}</> :
          data ? <><i />{status}</> : "Memuat sesi…"}
        <button className="g-icon" aria-label="Muat ulang sesi" disabled={working || reading} onClick={() => run()}><RefreshCw size={17} /></button>
      </div>
    </header>
    {error && <div className="a-error" role="alert">{error} <button className="g-link" onClick={() => run()}>Muat ulang</button></div>}
    {data?.paused && <div className="a-error" role="alert">
      <strong>{data.paused.code} · {data.paused.attempts} percobaan</strong> {data.paused.message}
      <p>Stok tetap. Melanjutkan sesi hanya memeriksa status. Setelah itu kamu bisa mencoba ulang balasan.</p>
      <button className="g-link" disabled={working} onClick={() => run({action:"RESUME"})}>Lanjutkan sesi</button>
    </div>}
    {!data && !error && <Loading label="Memuat sesi agen" />}
    {data && tasks && <FollowUps key={[data.order.id, data.stage, JSON.stringify(data.proofs)].join("/")}
      data={data} run={run} busy={locked} engine={engine} choose={choose} />}
    {data && !tasks && <div className="a-layout">
      <section className="g-panel a-order" aria-label="Tinjauan pesanan" aria-busy={working}>
        <OrderSummary data={data} />
        <Recommendation key={[data.order.id, data.stage, data.gate?.revision, JSON.stringify(data.proofs)].join("/")}
          data={data} run={run} busy={locked} engine={engine} />
      </section>
      <aside>
        <Composer key={"instruksi-" + data.order.id} data={data} run={run} busy={locked} start={newOrder}
          engine={engine} choose={choose} reading={reading} setReading={setReading} />
        <Timeline key={"aktivitas-" + data.order.id} data={data} />
      </aside>
    </div>}
    <footer className="a-foot"><Sparkles size={15} />{ONLINE_LAB ? "LangGraph · Sesi pribadi sementara" : "LangGraph lokal"} · Data sintetis · Tidak ada pesan yang dikirim ke petani</footer>
  </div>;
}

"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSession } from "@/components/AppShell";
import { AGENT_LAB, httpClient, LOCAL_LAB } from "@/lib/api/http-client";
import { AgentWorkspace } from "@/components/agent/AgentWorkspace";
import { formatEventTime, parseTrace, type TraceEvent } from "@/lib/trace";
import type { Approval, Order } from "@/lib/types";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  Landmark,
  LockKeyhole,
  MapPin,
  NotebookPen,
} from "lucide-react";
import { getActiveApprovals, getOrders, getLots, IS_DEMO_MODE, USE_TEAM } from "@/lib/api";
import { formatDateId, formatKg } from "@/lib/format";
import { type LotItem } from "@/lib/types";
import { downloadReport } from "@/lib/download";
import { draftReport } from "@/components/overview/reports";
import { readiness, total, destination } from "@/components/overview/shared";
import {
  Heading,
  Loading,
  Unavailable,
  Status,
  SearchBox,
  useResource,
} from "@/components/workspace/Common";

// A manager's preview of the six synthetic cases pending G1. Never derive actual FIELD assignments from /lots.
async function loadDraft() {
  if (!IS_DEMO_MODE) return null;
  const [orders, lots, approvals] = await Promise.all([getOrders(), getLots(), getActiveApprovals()]);
  const approval = approvals.find((a) => a.active && a.gate === "G1" && a.order_id === "demo-order-01");
  const order = orders.find((o) => o.id === approval?.order_id);
  if (!order || !approval) return null;
  const cases = readiness(order, lots).candidates.sort((a, b) => a.plot_code.localeCompare(b.plot_code));
  return cases.length ? { order, approval, cases } : null;
}

// Browser memory only. Each order revision owns its own set of unsent notes.
const draftStore = new Map<string, Record<string, string>>();
const hints: Record<string, string> = {
  P085: "Konfirmasi lokasi kebun dengan petani. Titik yang lama mungkin menunjukkan tempat penjemuran.",
  P089: "Tanyakan kapan salinan surat bisa tersedia dan catat tanggal yang disepakati.",
};
function CaseView({
  lot,
  back,
  note,
  edit,
  save,
  saved,
}: {
  lot: LotItem;
  back: () => void;
  note: string;
  edit: (v: string) => void;
  save: () => void;
  saved?: string;
}) {
  const changed = note !== (saved ?? "");
  return (
    <article className="w-case">
      <button className="g-link w-mobileback" onClick={back}>
        <ArrowLeft size={16} /> Semua kasus
      </button>
      <header className="g-flex">
        <div>
          <span className="w-caption">
            <MapPin size={15} />
            Kebun {lot.plot_code}
          </span>
          <h2>Petani {lot.farmer_code}</h2>
        </div>
        <Link className="g-link" href={"/kebun/" + encodeURIComponent(lot.plot_code)}>
          Detail kebun
          <ArrowUpRight size={17} />
        </Link>
      </header>
      <dl className="w-spec">
        <div>
          <dt>Kode lot</dt>
          <dd>{lot.lot_code}</dd>
        </div>
        <div>
          <dt>Berat</dt>
          <dd>{formatKg(lot.weight_kg)}</dd>
        </div>
        <div>
          <dt>Bukti asal</dt>
          <dd>
            <Status group="missing" />
          </dd>
        </div>
      </dl>
      <section className="w-suggestion">
        <FileText size={19} />
        <div>
          <h3>Yang perlu diperiksa</h3>
          <p>
            {hints[lot.plot_code] ??
              "Minta petugas mencocokkan bukti asal lot dengan kode kebun dan tanggal panen."}
          </p>
        </div>
      </section>
      <label className="w-label" htmlFor="case-note">
        Catatan pengurus
      </label>
      <textarea
        className="w-input"
        rows={3}
        id="case-note"
        maxLength={600}
        placeholder="Tulis arahan untuk kunjungan lapangan…"
        value={note}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="g-flex w-save">
        <span role="status">
          {changed ? (
            "Perubahan belum disimpan"
          ) : saved ? (
            <>
              <Check size={15} />
              Draf tersimpan di tab ini
            </>
          ) : (
            "Catatan hanya tersimpan sampai halaman dimuat ulang."
          )}
        </span>
        <button disabled={!changed} onClick={save} className="g-btn g-primary">
          <NotebookPen />
          {!note.trim() && saved ? "Hapus catatan" : "Simpan draf"}
        </button>
      </div>
    </article>
  );
}

function CaseBook({ data }: { data: NonNullable<Awaited<ReturnType<typeof loadDraft>>> }) {
  const { order, approval, cases } = data;
  const key = order.id + "-" + approval.id + "-" + approval.revision;
  const [saved, setSaved] = useState<Record<string, string>>(() => draftStore.get(key) ?? {});
  const [notes, setNotes] = useState(saved);
  const [query, setQuery] = useState("");
  const [selection, select] = useState(cases[0].id);
  const [open, setOpen] = useState(false);
  const matches = cases.filter((l) =>
    [l.farmer_code, l.plot_code, l.lot_code]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const lot = matches.find((c) => c.id === selection) ?? matches[0];
  function save() {
    const next = { ...saved, [lot.id]: (notes[lot.id] ?? "").trim() };
    draftStore.set(key, next);
    setSaved(next);
    setNotes({ ...notes, [lot.id]: next[lot.id] });
  }
  function download() {
    downloadReport("draf-tugas", draftReport(cases, order, approval, saved));
  }
  return (
    <div className="workspace">
      <Heading
        title="Tugas"
        subtitle={
          <>
            <Landmark size={16} />
            Koperasi Arabika Gayo
          </>
        }
        actions={
          <button className="g-btn" title="Unduh draf tugas (Excel .xlsx)" onClick={download}>
            <Download /> Unduh draf
          </button>
        }
      />
      <div className="w-taskbar">
        <div>
          <div className="w-context">
            {order.buyer_alias} · {destination(order.country)}
            <span />
            <CalendarDays size={15} />
            Tenggat {formatDateId(approval.due_on)}
          </div>
          <h2>Lengkapi bukti asal</h2>
          <p>
            {cases.length} petani · Potensi tambahan {formatKg(total(cases))}
          </p>
        </div>
        <div className="w-await">
          <span>
            <LockKeyhole size={15} />
            Menunggu izin G1
          </span>
          <Link
            className="g-btn"
            href={
              "/?order=" + encodeURIComponent(order.id) + "&review=" + encodeURIComponent(approval.id)
            }
          >
            Tinjau usulan <ArrowRight />
          </Link>
        </div>
      </div>
      <section className="g-panel w-casebook" data-open={open}>
        <div className="w-inbox">
          <div>
            <h2>
              Draf tugas <small>{matches.length}</small>
            </h2>
            <SearchBox value={query} onChange={setQuery} label="Cari petani, kebun, lot" />
          </div>
          {!matches.length && (
            <div className="g-empty">
              <p>Tidak ada kasus yang cocok.</p>
              <button className="g-btn" onClick={() => setQuery("")}>
                Hapus pencarian
              </button>
            </div>
          )}
          {matches.map((c) => (
            <button
              className="w-mail"
              key={c.id}
              aria-pressed={lot.id === c.id}
              onClick={() => {
                select(c.id);
                setOpen(true);
                if (window.matchMedia("(max-width:740px)").matches)
                  requestAnimationFrame(() =>
                    document.querySelector(".w-casebook")?.scrollIntoView({ block: "start" }),
                  );
              }}
            >
              <span className="w-caseicon">
                {saved[c.id] ? <Check size={19} /> : <ClipboardList size={19} />}
              </span>
              <span>
                <b>Petani {c.farmer_code}</b>
                <small>
                  {c.plot_code} · {c.lot_code}
                  {(notes[c.id] ?? "") !== (saved[c.id] ?? "")
                    ? " · Diubah"
                    : saved[c.id]
                      ? " · Dicatat"
                      : ""}
                </small>
              </span>
              <strong>{formatKg(c.weight_kg)}</strong>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        {lot ? (
          <CaseView
            key={lot.id}
            lot={lot}
            back={() => setOpen(false)}
            saved={saved[lot.id]}
            note={notes[lot.id] ?? ""}
            edit={(v) => setNotes({ ...notes, [lot.id]: v })}
            save={save}
          />
        ) : (
          <div className="g-empty w-muted">
            <ClipboardList size={30} />
            Pilih kasus untuk melihat rinciannya.
          </div>
        )}
      </section>
      <p className="g-foot">
        Draf belum dikirim ke petugas. Stok siap bertambah setelah pengurus memvalidasi bukti.
      </p>
    </div>
  );
}

function Drafts() {
  const { data, failed, retry } = useResource(loadDraft);
  if (failed) return <Unavailable message="Draf tugas belum dapat dimuat" retry={retry} />;
  if (data === undefined) return <Loading label="Memuat tugas" />;
  if (!data)
    return (
      <div className="workspace">
        <Heading title="Tugas" subtitle="Tindak lanjut lapangan" />
        <section className="g-panel g-empty">
          <ClipboardList size={26} />
          <h2>Tidak ada draf G1 yang menunggu.</h2>
          <p>Buka simulasi untuk memeriksa penugasan dan bukti.</p>
        </section>
      </div>
    );
  return <CaseBook data={data} />;
}

const TeamTasks = dynamic(() => import("@/components/TeamTasks"), { ssr: false });
const TaskDemo = dynamic(() => import("@/components/TaskDemo"), {
  ssr: false, loading: () => <p role="status">Menyiapkan simulasi…</p>,
});

function LabTrace({ order }: { order: Order }) {
  const [events, setEvents] = useState<TraceEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const items = parseTrace(await httpClient.readLabTrace(order.id));
        if (!cancelled) setEvents(items);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [order.id]);
  if (failed) return <p role="alert">Jejak belum bisa diverifikasi. Muat ulang halaman untuk mencoba lagi.</p>;
  if (!events) return <p role="status">Membaca jejak agen…</p>;
  const labels: Record<string,string> = {
    get_inventory:"Stok koperasi", check_documents:"Kelengkapan bukti",
    check_forest_overlap:"Pemeriksaan peta", draft_recovery:"Usulan tindak lanjut",
    G1:"Keputusan pengurus", optimize_order:"Perhitungan lot",
  };
  return <article className="py-5">
    <h2 className="text-lg font-bold">Jejak agen · {order.buyer_alias}</h2>
    <p className="mt-1 text-sm w-muted">Data sintetis dari LangGraph dan dua peta uji. Tanpa panggilan Gemini.</p>
    <ol className="mt-3 divide-y divide-[var(--g-rule)]">
      {events.map((e) => <li key={e.seq} className="flex items-start gap-3 py-3">
        <span className="tabular-nums text-[var(--g-muted)]">{String(e.seq).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{labels[e.tool] ?? e.tool}</p>
          <p className="break-words text-sm text-[var(--g-ink)]">{e.summary}</p>
          <p className="mt-1 break-all text-xs text-[var(--g-muted)] tabular-nums">{formatEventTime(e.created_at)} · {e.tool} · {e.result_code} · {e.duration_ms} ms</p>
        </div>
      </li>)}
    </ol>
  </article>;
}

function ReadOnlyG1() {
  const [summary, setSummary] = useState<{ orders: Order[]; approvals: Approval[] } | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getOrders(), getActiveApprovals()]).then(([orders, approvals]) => {
      if (!Array.isArray(orders) || !Array.isArray(approvals)) throw new Error("Format belum sesuai.");
      const active = approvals.filter((a) => a.gate === "G1" && a.active === true);
      if (active.some((a) => !a.id || !a.subject_id || !Number.isInteger(a.revision) ||
          typeof a.summary !== "string" || typeof a.due_on !== "string" ||
          !orders.some((o) => o.id === a.order_id && o.buyer_alias && Number.isInteger(o.order_version)))) {
        throw new Error("Draf belum cocok dengan pesanan.");
      }
      if (!cancelled) setSummary({ orders, approvals: active });
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [retry]);

  if (error) return (
    <section role="alert" className="g-panel space-y-3 p-5">
      <p>Data izin belum dapat dicocokkan. Periksa koneksi dan kontrak pesanan di server.</p>
      <button className="g-btn g-primary" onClick={() => {
        setError(false); setRetry((value) => value + 1);
      }}>Coba lagi</button>
    </section>
  );
  if (!summary) return <p role="status">Memeriksa persetujuan aktif…</p>;
  return (
    <section className="g-panel divide-y divide-[var(--g-rule)] px-5">
      {summary.approvals.length === 0 && <p className="py-5">Tidak ada G1 aktif pada respons ini.</p>}
      {summary.approvals.map((approval) => {
        const order = summary.orders.find((item) => item.id === approval.order_id)!;
        return (
          <article key={approval.id} className="space-y-2 py-5">
            <p className="text-sm font-semibold text-[var(--g-green)]">{order.buyer_alias} · Pesanan v{order.order_version} · G1 revisi {approval.revision}</p>
            <h2 className="text-lg font-bold">{approval.summary}</h2>
            <p className="text-sm w-muted">Tenggat {formatDateId(approval.due_on)}</p>
            <p className="break-all text-sm w-muted">ID draf {approval.subject_id}</p>
          </article>
        );
      })}
      {LOCAL_LAB && summary.orders.map((order) => <LabTrace order={order} key={order.id} />)}
      <p className="py-4 text-sm w-muted">Cocokkan penerima dan versi draf dengan pengurus. Keputusan G1, daftar tugas dan tinjauan bukti menunggu kontrak server tim.</p>
    </section>
  );
}


export default function Tasks() {
  const user = useSession();
  const [simulate, setSimulate] = useState(false);
  if (!user) return null;
  if (AGENT_LAB && user.is_demo && user.role === "MANAGER") return <AgentWorkspace tasks />;
  if (USE_TEAM) return <TeamTasks user={user} />;
  if (IS_DEMO_MODE && user.is_demo && user.role === "MANAGER") {
    return (
      <>
        <div className="w-taskviews" role="group" aria-label="Tampilan tugas sintetis">
          <button type="button" className="g-btn" aria-pressed={!simulate}
            onClick={() => setSimulate(false)}>Draf & catatan</button>
          <button type="button" className="g-btn" aria-pressed={simulate}
            onClick={() => setSimulate(true)}>Simulasi G1 & bukti</button>
        </div>
        {simulate ? <TaskDemo /> : <Drafts />}
      </>
    );
  }
  return (
    <div className="workspace">
      <Heading title="Tugas lapangan" subtitle={LOCAL_LAB ? "Lab sintetis · Hanya baca" : "API · Hanya baca"} />
      {user.role === "MANAGER" ? <ReadOnlyG1 /> :
        <p className="g-panel g-empty">Daftar tugas Anda menunggu koneksi layanan penugasan.</p>}
    </div>
  );
}

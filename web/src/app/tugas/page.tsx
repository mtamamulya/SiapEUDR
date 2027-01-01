"use client";
import { useState } from "react";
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
import { getActiveApprovals, getOrders, getLots, IS_DEMO_MODE } from "@/lib/api";
import { formatDateId, formatKg } from "@/lib/format";
import { type LotItem } from "@/lib/types";
import { downloadSheet, readiness, total, destination } from "@/components/overview/shared";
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
  const approval = approvals.find((a) => a.active && a.gate === "G1" && a.id === "demo-g1-01");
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
    downloadSheet("SiapEUDR-draf-tugas", [
      ["Draf internal", order.buyer_alias, "Menunggu G1"],
      ["Petani", "Kebun", "Lot", "Berat (kg)", "Tenggat", "Catatan tersimpan"],
      ...cases.map((l) => [
        l.farmer_code,
        l.plot_code,
        l.lot_code,
        l.weight_kg,
        approval.due_on,
        saved[l.id] ?? "",
      ]),
    ]);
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
          <button className="g-btn" onClick={download}>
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

export default function Tasks() {
  const { data, failed, retry } = useResource(loadDraft);
  if (failed) return <Unavailable message="Draf tugas belum dapat dimuat" retry={retry} />;
  if (data === undefined) return <Loading label="Memuat tugas" />;
  if (!data)
    return (
      <div className="workspace">
        <Heading title="Tugas" subtitle="Tindak lanjut lapangan" />
        <section className="g-panel g-empty">
          <ClipboardList size={26} />
          <h2>{IS_DEMO_MODE ? "Belum ada tugas yang menunggu" : "Layanan tugas belum terhubung"}</h2>
        </section>
      </div>
    );
  return <CaseBook data={data} />;
}

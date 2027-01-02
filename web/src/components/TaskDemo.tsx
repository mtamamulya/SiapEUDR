"use client";

import { useState, type ComponentProps } from "react";
import { DEMO_LOTS } from "@/lib/api/demo-fixture";
import { readDemo, saveDemo } from "@/lib/api/demo-session";
import { caseList, demoStep, FIELD_ID, MANAGER_ID, replyExample } from "@/lib/api/task-demo";
import { formatDateId, formatKg } from "@/lib/format";
import type { Role } from "@/lib/types";

const cases = caseList(DEMO_LOTS);
const panel = "g-panel min-w-0 p-5 sm:p-6";
const primary = "g-btn g-primary";
const secondary = "g-btn";
const input = "w-input mt-2";
const label = "text-sm font-semibold";
const note = "text-sm leading-6 w-muted";

function EvidenceForm({ onReply, needsLocation }: {
  onReply: (text: string, proof: boolean, locationConfirmed: boolean) => void;
  needsLocation: boolean;
}) {
  const [text, setText] = useState("");
  const [proof, setProof] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const submit: ComponentProps<"form">["onSubmit"] = (event) => {
    event.preventDefault();
    if (!text.trim()) return setMessage("Isi balasan sebelum menyimpan.");
    onReply(text, proof, confirmed);
    setMessage("");
    setText("");
    setProof(false);
    setConfirmed(false);
  };
  return (
    <form className="mt-4 space-y-3" onSubmit={submit}>
      <label className={label}>Balasan petugas
        <textarea className={input} value={text} rows={3} maxLength={800} required
          placeholder="Gunakan contoh sintetis tanpa data pribadi."
          onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" className="min-h-10 text-sm font-semibold text-[var(--g-green)] underline" onClick={() => setText(replyExample)}>
        Gunakan contoh tempat jemur
      </button>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={proof} className="size-5 accent-[var(--g-green)]"
          onChange={(event) => setProof(event.target.checked)} />
        Lampirkan contoh bukti sintetis
      </label>
      <p className={note}>Lampiran berupa penanda lokal. Tidak ada berkas atau lokasi yang dikirim.</p>
      {needsLocation && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-5 accent-[var(--g-green)]" checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)} />
          Lokasi kebun sudah dikonfirmasi dalam contoh bukti baru.
        </label>
      )}
      {message && <p role="alert" className="text-sm text-[#9e3420]">{message}</p>}
      <button className={primary}>Simpan balasan simulasi</button>
    </form>
  );
}

export default function TaskDemo() {
  const [state, setState] = useState(readDemo);
  const [role, setRole] = useState<Role>("MANAGER");
  const [selected, setSelected] = useState(cases[0].lot_code);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const manager = role === "MANAGER";
  const assigned = state.mode === "ASSIGNED";
  const { approval, order, stock, events } = state;
  const gap = Math.max(order.target_kg - stock.ready, 0);
  const activeLot = state.lots.find((item) => item.lot_code === selected)!;
  const reply = state.replies[selected];
  const underReview = activeLot.evidence_status === "PENDING_REVIEW";
  const complete = activeLot.evidence_status === "COMPLETE";
  const potential = cases.reduce((sum, item) => sum + item.weight_kg, 0);
  const awaiting = state.lots.filter((item) => item.evidence_status === "PENDING_REVIEW").length;
  function step(action: Parameters<typeof demoStep>[2]) {
    const actor = { role, id: manager ? MANAGER_ID : FIELD_ID };
    const changed = demoStep(readDemo(), actor, action);
    setState(saveDemo(changed));
    setRejecting(false);
    setReason("");
  }
  function reset() {
    setState(saveDemo());
    setRole("MANAGER");
    setSelected(cases[0].lot_code);
    setRejecting(false);
    setReason("");
  }

  return (
    <div className="workspace w-simulation">
      <header className="g-heading w-heading">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">Tugas lapangan</h1>
          <p className={note}>Data sintetis · Simulasi lokal tanpa pengiriman pesan. Muat ulang untuk mengatur ulang.</p>
        </div>
        {manager && <button className={secondary} onClick={reset}>Ulangi simulasi</button>}
      </header>
      {assigned && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
          <p className={label}>{manager ? "Pengurus · " + awaiting + " bukti menunggu tinjauan" : "Pratinjau petugas · Satu tugas milik Anda"}</p>
          <button className={secondary} onClick={() => setRole(manager ? "FIELD" : "MANAGER")}>
            {manager ? "Pratinjau sebagai petugas" : "Tutup pratinjau petugas"}
          </button>
        </div>
      )}
      {manager && (
        <section className="w-taskbar">
          <div>
            <p className="w-context">{order.buyer_alias} · Pesanan v{order.order_version} · {formatDateId(order.due_on)}</p>
            <h2 className="mt-2 text-xl font-bold tabular-nums">{gap ? "Kurang " + formatKg(gap) : "Stok cukup untuk diperiksa"}</h2>
          </div>
          <div>
            <p className="w-context">Siap dari target {formatKg(order.target_kg)}</p>
            <p className="mt-2 text-xl font-bold tabular-nums">{formatKg(stock.ready)}</p>
          </div>
        </section>
      )}
      <p role="status" className={note}>{events.at(-1)}</p>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className={panel}>
          <h2 className="text-base font-bold">{assigned ? "Tugas 01 · Enam kasus" : "Enam kasus kurang bukti"}</h2>
          <p className={note}>{assigned ? "Pilih kasus untuk melihat balasan." : "Belum ada tugas lapangan."}</p>
          <ul className="mt-4 divide-y divide-[var(--g-rule)]">
            {cases.map((item) => {
              const lot = state.lots.find((l) => l.id === item.id)!;
              const status = lot.evidence_status === "COMPLETE" ? "Diterima"
                : lot.evidence_status === "PENDING_REVIEW" ? "Menunggu tinjauan"
                : state.replies[lot.lot_code]?.needsLocation ? "Konfirmasi lokasi" : "Perlu bukti";
              const body = (
                <>
                  <span className="block">
                    <span className={label}>{item.lot_code} · {item.farmer_code}</span>
                    <span className="mt-0.5 block text-xs leading-5 w-muted">{assigned ? status : item.hold_reason}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatKg(item.weight_kg)}</span>
                </>
              );
              const row = "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-3 text-left";
              return (
                <li key={item.id}>
                  {assigned ? (
                    <button className={row + " aria-pressed:bg-[var(--g-pale)] hover:bg-[var(--g-pale)]"}
                      aria-pressed={selected === item.lot_code} onClick={() => setSelected(item.lot_code)}>
                      {body}
                    </button>
                  ) : <div className={row}>{body}</div>}
                </li>
              );
            })}
          </ul>
        </section>

        {manager && approval && (
          <section className={panel + " space-y-4"}>
            <p className="text-sm font-semibold text-[#89541a]">G1 menunggu · Revisi {approval.revision}</p>
            <h2 className="text-xl font-bold">{state.mode === "CONTACT" ? "Hubungi enam petani?" : "Tugaskan petugas lapangan?"}</h2>
            <p className={note}>{state.mode === "CONTACT" ? "Penerima simulasi F085–F090. Tolak kontak untuk mengusulkan kunjungan petugas." : "Petugas 01 akan mendapat satu tugas dengan enam kasus setelah Anda setujui."}</p>
            <dl className="grid gap-3 rounded-xl bg-[var(--g-pale)] p-4 text-sm">
              {[
                ["Bukti", "Lokasi dan panen"],
                ["Tenggat", formatDateId(approval.due_on)],
                ["Potensi", formatKg(potential)],
                ["Draf", approval.subject_id],
              ].map(([key, value]) => (
                <div className="flex flex-wrap justify-between gap-1" key={key}>
                  <dt className="w-muted">{key}</dt><dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {rejecting ? (
              <form className="space-y-3" onSubmit={(e) => {
                e.preventDefault();
                step({ type: "REJECT", reason, approval, orderVersion: order.order_version });
              }}>
                <label className={label}>Alasan penolakan simulasi
                  <textarea required maxLength={300} value={reason} className={input}
                    placeholder="Misalnya, minta bantuan petugas lapangan"
                    onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button disabled={!reason.trim()} className={primary}>Konfirmasi penolakan</button>
                  <button type="button" className={secondary} onClick={() => setRejecting(false)}>Batal</button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button className={primary} onClick={() => step({ type: "APPROVE", approval, orderVersion: order.order_version })}>
                  {state.mode === "CONTACT" ? "Setujui kontak simulasi" : "Setujui tugas simulasi"}
                </button>
                <button className={secondary} onClick={() => setRejecting(true)}>Tolak</button>
              </div>
            )}
            <button className="min-h-10 text-sm font-semibold w-muted underline" onClick={() => step({ type: "CONFLICT" })}>
              Simulasikan konflik versi 409
            </button>
          </section>
        )}

        {assigned && (
          <section className={panel + " space-y-3"} key={selected}>
            <h2 className="text-xl font-bold">{selected} · Kebun {activeLot.plot_code}</h2>
            <p className={note}>{complete ? "Bukti diterima. Stok simulasi sudah diperbarui." : activeLot.hold_reason}</p>
            {reply && (
              <div className="space-y-2 rounded-xl bg-[var(--g-pale)] p-4 text-sm">
                <p className="font-semibold">Balasan petugas</p>
                <p className="whitespace-pre-line [overflow-wrap:anywhere]">{reply.text}</p>
                <p className="w-muted">{reply.hasProof ? "Contoh bukti sintetis dilampirkan." : "Tanpa lampiran."}</p>
              </div>
            )}
            {reply?.needsLocation && (
              <p className="rounded-xl bg-[#fff5e2] p-4 text-sm leading-6 text-[#89541a]">
                Contoh klarifikasi lokal untuk tempat jemur. Pin lama belum menunjukkan lokasi kebun.
                Bisakah Anda mengonfirmasi lokasi kebun? Poligon tetap sama. Belum ada analisis Gemini.
              </p>
            )}
            {!manager && !underReview && !complete && (
              <EvidenceForm needsLocation={Boolean(reply?.needsLocation)}
                onReply={(text, hasProof, locationConfirmed) => step({ type: "REPLY", code: selected, text, hasProof, locationConfirmed })} />
            )}
            {underReview && <p className={note}>Menunggu tinjauan pengurus. Stok siap belum bertambah.</p>}
            {manager && underReview && (
              <div className="flex flex-wrap gap-2">
                <button className={primary} onClick={() => step({ type: "ACCEPT", code: selected })}>Terima bukti simulasi</button>
                <button className={secondary} onClick={() => step({ type: "RETURN", code: selected })}>Minta perbaikan</button>
              </div>
            )}
          </section>
        )}
        {!assigned && !approval && (
          <section className={panel}>
            <h2 className="font-bold">Tidak ada izin aktif</h2>
            <p className={note}>Tindak lanjut memerlukan peninjauan baru. Stok siap tetap sama.</p>
          </section>
        )}
      </div>
      {manager && (
        <details className={panel}>
          <summary className="cursor-pointer text-sm font-semibold">Riwayat simulasi lokal · {events.length} langkah</summary>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm w-muted">
            {events.map((event, i) => <li key={i}>{event}</li>)}
          </ol>
          <p className="mt-3 text-xs w-muted">Jejak agen asli memerlukan layanan server. Simulasi tidak menetapkan lot atau menerbitkan paket.</p>
        </details>
      )}
    </div>
  );
}

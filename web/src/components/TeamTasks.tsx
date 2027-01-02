"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { downloadProof } from "@/lib/download";
import { useSearchParams } from "next/navigation";
import { Copy, Link2, ShieldOff } from "lucide-react";
import { Heading, Loading, Unavailable, useResource } from "./workspace/Common";
import { formatKg, formatDateId } from "@/lib/format";
import {
  formatEventTime,
  mergeTraceEvents,
  shouldPollEvents,
  type TraceEvent,
} from "@/lib/trace";
import { validatePinInputs } from "@/lib/validation";
import { ApiError, type UserMe } from "@/lib/types";
import {
  decide,
  fetchTraceAfter,
  grantTaskAccess,
  readPlans,
  readProof,
  replyTask,
  reviewProof,
  revokeTaskAccess,
  runOrder,
  teamOrders,
  teamRun,
  teamTasks,
  teamTrace,
  uploadProof,
  type CaseAccessGrant,
  type Task,
} from "@/lib/api/team";

type Action = (label: string, fn: (key: string) => Promise<unknown>) => void;
const statusLabels = {
  OPEN: "Terbuka",
  PENDING_REVIEW: "Perlu tinjauan",
  COMPLETED: "Selesai",
  SUPERSEDED: "Versi lama",
};

function Case({
  task,
  manager,
  act,
  busy,
}: {
  task: Task;
  manager: boolean;
  act: Action;
  busy: boolean;
}) {
  const [lot, setLot] = useState(task.lot_ids[0]);
  const [lonRaw, setLonRaw] = useState("");
  const [latRaw, setLatRaw] = useState("");
  const [pinError, setPinError] = useState("");
  const [downloadError, setDownloadError] = useState(false);
  const [access, setAccess] = useState<CaseAccessGrant | null>(null);
  const [accessMsg, setAccessMsg] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const accessKeys = useRef<{ grant?: string; revoke?: string }>({});

  const shareUrl =
    access && typeof window !== "undefined"
      ? `${window.location.origin}/respons/${encodeURIComponent(task.id)}#token=${encodeURIComponent(access.token)}`
      : "";

  async function handleGrant() {
    if (accessBusy || busy) return;
    const key = accessKeys.current.grant ?? crypto.randomUUID();
    accessKeys.current.grant = key;
    setAccessBusy(true);
    setAccessMsg("");
    try {
      const granted = await grantTaskAccess(task.id, key);
      accessKeys.current.grant = undefined;
      setAccess(granted);
      setAccessMsg("Tautan aktif untuk satu kasus ini. Membuat tautan baru akan mencabut tautan sebelumnya.");
    } catch (error) {
      setAccessMsg(
        error instanceof ApiError
          ? error.message
          : "Gagal membuat tautan respons. Coba lagi dengan aksi yang sama."
      );
    } finally {
      setAccessBusy(false);
    }
  }

  async function handleRevoke() {
    if (accessBusy || busy) return;
    const key = accessKeys.current.revoke ?? crypto.randomUUID();
    accessKeys.current.revoke = key;
    setAccessBusy(true);
    setAccessMsg("");
    try {
      await revokeTaskAccess(task.id, key);
      accessKeys.current.revoke = undefined;
      setAccess(null);
      setAccessMsg("Tautan respons petani telah dicabut.");
    } catch (error) {
      setAccessMsg(
        error instanceof ApiError
          ? error.message
          : "Gagal mencabut tautan. Coba lagi."
      );
    } finally {
      setAccessBusy(false);
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setAccessMsg("Tautan disalin. Bagikan hanya untuk kasus petani ini.");
    } catch {
      setAccessMsg("Gagal menyalin otomatis. Salin tautan dari kotak di atas.");
    }
  }

  return (
    <article className="g-panel w-team-form">
      <header>
        <h2>
          Petani {task.farmer_code} · {formatKg(task.potential_kg)}
        </h2>
        <p>
          {statusLabels[task.status]} · {formatDateId(task.due_on)} ·{" "}
          {task.type === "FIELD_TASK" ? "Kunjungan" : "Kontak simulasi"}
        </p>
      </header>

      {task.latest_reply && (
        <div>
          <b>Balasan terakhir</b>
          <p className="[overflow-wrap:anywhere]">{task.latest_reply.text}</p>
          {task.latest_reply.pin && (
            <p className="text-xs w-muted tabular-nums">
              Pin pembanding: bujur {task.latest_reply.pin.lon}, lintang{" "}
              {task.latest_reply.pin.lat} (tidak mengubah poligon asli)
            </p>
          )}
          <p className="w-muted">
            {task.latest_reply.analysis.mode === "LOCAL_RULES"
              ? "Aturan lokal"
              : task.latest_reply.analysis.mode}{" "}
            · {task.latest_reply.analysis.summary}{" "}
            {task.latest_reply.analysis.question}
          </p>
        </div>
      )}

      {manager && task.status !== "SUPERSEDED" && (
        <section
          aria-label="Kontrol tautan respons petani"
          className="w-team-form rounded-xl bg-[var(--g-pale)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm">Tautan respons petani (1 kasus)</strong>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="g-btn"
                disabled={accessBusy || busy}
                onClick={handleGrant}
                aria-label={"Buat tautan respons petani untuk " + task.farmer_code}
              >
                <Link2 size={16} aria-hidden />
                {accessBusy ? "Memproses…" : access ? "Buat ulang tautan" : "Buat tautan respons"}
              </button>
              <button
                type="button"
                className="g-btn"
                disabled={accessBusy || busy}
                onClick={handleRevoke}
                aria-label={"Cabut tautan respons petani untuk " + task.farmer_code}
              >
                <ShieldOff size={16} aria-hidden />
                Cabut tautan
              </button>
            </div>
          </div>

          {access && (
            <div className="space-y-2 text-xs">
              <p className="tabular-nums text-[var(--g-ink)]">
                Berlaku hingga: <strong>{formatEventTime(access.expires_at)}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label={"Tautan respons petani untuk " + task.farmer_code}
                  className="w-input min-w-0 flex-1 text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  className="g-btn"
                  onClick={handleCopy}
                  aria-label={"Salin tautan respons petani untuk " + task.farmer_code}
                >
                  <Copy size={16} aria-hidden />
                  Salin
                </button>
              </div>
              <p className="text-[#89541a]">
                Bagikan tautan hanya kepada pihak yang terkait kasus {task.farmer_code}. Token tidak disimpan ulang setelah halaman dimuat ulang.
              </p>
            </div>
          )}
          {accessMsg && (
            <p role="status" className="text-xs w-muted">
              {accessMsg}
            </p>
          )}
        </section>
      )}

      {!manager && task.status === "OPEN" && task.type === "FIELD_TASK" && (
        <>
          <label>
            Lot kasus
            <select
              className="w-input"
              value={lot}
              disabled={busy}
              onChange={(e) => setLot(e.target.value)}
            >
              {task.lot_ids.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
          <form
            key={"reply-" + lot}
            className="w-team-form"
            onSubmit={(e) => {
              e.preventDefault();
              const text = String(new FormData(e.currentTarget).get("text")).trim();
              const pinResult = validatePinInputs(lonRaw, latRaw);
              if (pinResult.error) {
                setPinError(pinResult.error);
                return;
              }
              setPinError("");
              if (text) {
                const sig = JSON.stringify(["balasan", task.id, lot, text, pinResult.pin ?? null]);
                act(sig, (k) => replyTask(task.id, lot, text, k, pinResult.pin));
              }
            }}
          >
            <label>
              Balasan
              <textarea className="w-input" name="text" required maxLength={2000} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Bujur / lon (opsional)
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-input tabular-nums"
                  placeholder="96.8010"
                  value={lonRaw}
                  disabled={busy}
                  aria-invalid={Boolean(pinError)}
                  aria-describedby={pinError ? "pin-err-" + task.id : "pin-note-" + task.id}
                  onChange={(e) => {
                    setLonRaw(e.target.value);
                    if (pinError) setPinError("");
                  }}
                />
              </label>
              <label>
                Lintang / lat (opsional)
                <input
                  type="text"
                  inputMode="decimal"
                  className="w-input tabular-nums"
                  placeholder="4.6210"
                  value={latRaw}
                  disabled={busy}
                  aria-invalid={Boolean(pinError)}
                  aria-describedby={pinError ? "pin-err-" + task.id : "pin-note-" + task.id}
                  onChange={(e) => {
                    setLatRaw(e.target.value);
                    if (pinError) setPinError("");
                  }}
                />
              </label>
            </div>
            <p id={"pin-note-" + task.id} className="text-xs w-muted">
              Pin bersifat opsional untuk pembanding lokasi dan tidak mengubah batas poligon kebun asli.
            </p>
            {pinError && (
              <p id={"pin-err-" + task.id} role="alert" className="w-invalid">
                {pinError}
              </p>
            )}
            <button className="g-btn" disabled={busy}>
              Simpan balasan
            </button>
          </form>
          <form
            key={"file-" + lot}
            className="w-team-form"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              data.set("lot_id", lot);
              const file = data.get("file");
              if (file instanceof File) {
                act(
                  JSON.stringify(["bukti", task.id, lot, file.name, file.size, file.lastModified]),
                  (key) => uploadProof(task.id, data, key)
                );
              }
            }}
          >
            <label>
              Bukti asal · PDF, PNG atau JPEG hingga 5 MB
              <input type="file" required name="file" accept=".pdf,.png,.jpg,.jpeg" />
            </label>
            <button className="g-btn g-primary" disabled={busy}>
              Unggah untuk ditinjau
            </button>
          </form>
        </>
      )}

      {task.evidence.map((proof) => (
        <section key={proof.id} className="w-team-form">
          <p>
            {proof.filename} ·{" "}
            {proof.status === "PENDING"
              ? "Menunggu pengurus"
              : proof.status === "ACCEPTED"
                ? "Diterima"
                : "Dikembalikan"}
          </p>
          {proof.review_reason && <p>{proof.review_reason}</p>}
          {manager && task.status !== "SUPERSEDED" && proof.status === "PENDING" && (
            <>
              <button
                className="g-btn"
                disabled={busy}
                onClick={async () => {
                  try {
                    const blob = await readProof(proof.id);
                    downloadProof(proof.id, blob);
                    setDownloadError(false);
                  } catch {
                    setDownloadError(true);
                  }
                }}
              >
                Unduh untuk diperiksa
              </button>
              {downloadError && <p role="alert">Berkas tidak dapat diunduh.</p>}
              <form
                className="w-team-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const btn = (e.nativeEvent as SubmitEvent).submitter;
                  if (!(btn instanceof HTMLButtonElement)) return;
                  const decision = btn.value;
                  const reason = String(new FormData(e.currentTarget).get("reason")).trim();
                  if (reason && (decision === "ACCEPT" || decision === "REJECT")) {
                    act(JSON.stringify([proof.id, decision, reason]), (k) =>
                      reviewProof(proof.id, decision, reason, k)
                    );
                  }
                }}
              >
                <label>
                  Alasan tinjauan
                  <input className="w-input" name="reason" required maxLength={250} />
                </label>
                <div className="g-actions">
                  <button className="g-btn" value="REJECT" disabled={busy}>
                    Kembalikan
                  </button>
                  <button className="g-btn g-primary" value="ACCEPT" disabled={busy}>
                    Terima bukti
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      ))}
    </article>
  );
}

export default function TeamTasks({ user }: { user: UserMe }) {
  const params = useSearchParams();
  const manager = user.role === "MANAGER";
  const [selected, select] = useState(params.get("order") ?? "");
  const [revision, refresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryState, setRetryState] = useState<{
    status: number;
    label: string;
    fn: (key: string) => Promise<unknown>;
  } | null>(null);
  const [polledTrace, setPolledTrace] = useState<{
    orderId: string;
    events: TraceEvent[];
    error: string;
  } | null>(null);
  const pending = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    const tasks = await teamTasks();
    const orders = manager ? await teamOrders() : [];
    const order = orders.find((o) => o.id === selected) ?? orders[0];
    const [run, trace] = order
      ? await Promise.all([teamRun(order), teamTrace(order.id)])
      : [null, [] as TraceEvent[]];
    let stale = false;
    let plans = null;
    if (order && run) {
      try {
        plans = await readPlans(order, run);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) stale = true;
        else throw error;
      }
    }
    return { orders, order, run, trace, tasks, selected, revision, plans, stale };
  }, [manager, selected, revision]);

  const { data, failed, retry } = useResource(load);

  const activeOrderId = data?.order?.id ?? "";
  const activeOrderStatus = data?.order?.status ?? null;
  const activeRunStage = data?.run?.stage ?? null;
  const initialEvents = data?.trace;
  const pollingAllowed =
    manager &&
    Boolean(activeOrderId) &&
    shouldPollEvents(activeOrderStatus, activeRunStage);

  const displayTrace = useMemo(
    () =>
      polledTrace && polledTrace.orderId === activeOrderId
        ? polledTrace.events
        : (initialEvents ?? []),
    [polledTrace, activeOrderId, initialEvents]
  );
  const lastSeqRef = useRef(0);
  useEffect(() => {
    lastSeqRef.current = displayTrace.length
      ? displayTrace[displayTrace.length - 1].seq
      : 0;
  }, [displayTrace]);

  // Polling inkremental 2 detik hanya saat run/pesanan aktif, berhenti otomatis saat jeda/error/tab tersembunyi.
  useEffect(() => {
    if (!pollingAllowed || !activeOrderId) return;
    let disposed = false;
    let inFlight = false;
    let stoppedByError = false;
    let controller: AbortController | null = null;

    async function tick() {
      if (disposed || inFlight || stoppedByError) return;
      if (typeof document !== "undefined" && document.hidden) return;
      inFlight = true;
      controller = new AbortController();
      try {
        const incoming = await fetchTraceAfter(
          activeOrderId,
          lastSeqRef.current,
          controller.signal
        );
        if (disposed) return;
        if (incoming.length > 0) {
          setPolledTrace((prev) => {
            const base =
              prev && prev.orderId === activeOrderId
                ? prev.events
                : (initialEvents ?? []);
            const merged = mergeTraceEvents(base, incoming);
            lastSeqRef.current = merged.length ? merged[merged.length - 1].seq : 0;
            return { orderId: activeOrderId, events: merged, error: "" };
          });
        }
      } catch (err) {
        if (disposed) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        stoppedByError = true;
        setPolledTrace((prev) => ({
          orderId: activeOrderId,
          events:
            prev && prev.orderId === activeOrderId
              ? prev.events
              : (initialEvents ?? []),
          error:
            err instanceof ApiError
              ? `Pembaruan otomatis dijeda (${err.status}): ${err.message}`
              : "Pembaruan otomatis dijeda karena koneksi terputus.",
        }));
      } finally {
        inFlight = false;
        controller = null;
      }
    }

    const timer = window.setInterval(() => {
      void tick();
    }, 2000);
    const onVisibility = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      controller?.abort();
    };
  }, [pollingAllowed, activeOrderId, initialEvents]);

  if (failed)
    return <Unavailable message="Tugas dan izin belum dapat dicocokkan" retry={retry} />;
  if (!data || data.selected !== selected || data.revision !== revision)
    return <Loading label="Memeriksa tugas dan versi" />;

  const { orders, order, run, tasks } = data;
  const proposal = data.stale ? null : run?.pending;
  const visible = manager
    ? tasks.filter(
        (t) => t.order_id === order?.id && t.order_version === order.order_version
      )
    : tasks;
  const lastEvent = displayTrace.length
    ? displayTrace[displayTrace.length - 1]
    : null;
  const pollError =
    polledTrace && polledTrace.orderId === activeOrderId ? polledTrace.error : "";

  const act: Action = async (label, fn) => {
    if (busy) return;
    const key = pending.current.get(label) ?? crypto.randomUUID();
    pending.current.set(label, key);
    setBusy(true);
    setNotice("");
    setRetryState(null);
    try {
      await fn(key);
      pending.current.delete(label);
      setPolledTrace(null);
      setNotice("Tersimpan. Data dimuat ulang dari server.");
      refresh((n) => n + 1);
      window.dispatchEvent(new Event("siapeudr:changed"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        pending.current.clear();
        setPolledTrace(null);
        setNotice("Data berubah. Periksa kembali versi dan izin sebelum melanjutkan.");
        refresh((n) => n + 1);
        window.dispatchEvent(new Event("siapeudr:changed"));
      } else if (error instanceof ApiError && (error.status === 429 || error.status === 503)) {
        setRetryState({ status: error.status, label, fn });
        setNotice(
          `Layanan sedang tertunda (${error.status}). Tidak ada pengiriman ulang otomatis. ${error.message}`
        );
      } else {
        setNotice(
          error instanceof ApiError
            ? error.message
            : "Hasil belum diketahui. Coba lagi dengan masukan yang sama."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="workspace">
      <Heading
        title="Tugas"
        subtitle={user.is_demo ? "Server tim · Data sintetis" : "Tugas koperasi"}
      />
      {notice && (
        <div className="w-alert w-team-form" role="status">
          <p>{notice}</p>
          {retryState && (
            <div className="space-y-2 text-xs">
              <p>
                Tahap terakhir diketahui:{" "}
                <strong>{run?.stage ?? order?.status ?? "Belum tersedia"}</strong>
                {lastEvent
                  ? ` · Event #${lastEvent.seq} (${lastEvent.tool} · ${lastEvent.result_code})`
                  : ""}
              </p>
              <button
                type="button"
                className="g-btn g-primary"
                disabled={busy}
                onClick={() => void act(retryState.label, retryState.fn)}
              >
                {busy ? "Melanjutkan…" : "Lanjutkan dengan kunci yang sama"}
              </button>
            </div>
          )}
        </div>
      )}

      {manager && order && (
        <section className="g-panel w-team-form" key={order.id + "-" + revision}>
          <label>
            Pesanan
            <select
              className="w-input"
              value={order.id}
              disabled={busy}
              onChange={(e) => {
                select(e.target.value);
                setPolledTrace(null);
                setRetryState(null);
                setNotice("");
              }}
            >
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.buyer_alias} · v{o.order_version}
                </option>
              ))}
            </select>
          </label>
          <p className="tabular-nums">
            Target {formatKg(order.target_kg)} · Tenggat {formatDateId(order.due_on)}
          </p>
          {data.stale ? (
            <p role="alert">
              Stok atau versi berubah. Periksa ulang untuk memperbarui rencana dan izin.
            </p>
          ) : (
            run && (
              <p className="tabular-nums">
                Hasil pemeriksaan terakhir · {formatKg(run.available_kg)} tersedia · Kurang{" "}
                {formatKg(run.shortfall_kg)} · Tahap {run.stage}
              </p>
            )
          )}
          {!!data.plans?.plans.length && (
            <section>
              <h2>Usulan lot</h2>
              <p className="w-muted">
                Belum dialokasikan. G2 dan G3 memerlukan layanan lanjutan.
              </p>
              <ul>
                {data.plans.plans.map((plan) => (
                  <li key={plan.id} className="tabular-nums">
                    {plan.strategies.join(" / ")} · {formatKg(plan.kg)} ·{" "}
                    {plan.farmer_count} petani · Rp{plan.cost_idr.toLocaleString("id-ID")} ·{" "}
                    {formatDateId(plan.ready_on)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {["DRAFT", "WAITING_DATA", "READY", "BLOCKED"].includes(order.status) && (
            <button
              className="g-btn"
              disabled={busy}
              onClick={() =>
                act("run-" + order.id + "-" + order.order_version, (k) =>
                  runOrder(order, k)
                )
              }
            >
              {run ? "Periksa ulang stok dan bukti" : "Konfirmasi dan periksa pesanan"}
            </button>
          )}
          {proposal && (
            <section className="w-team-form">
              <h2>
                G1 revisi {proposal.revision} ·{" "}
                {proposal.mode === "CONTACT" ? "Kontak simulasi" : "Penugasan lapangan"}
              </h2>
              <p className="tabular-nums">
                {proposal.reason} Bukti asal · {formatKg(proposal.potential_kg)} ·{" "}
                {formatDateId(proposal.due_at)}
              </p>
              <ul>
                {proposal.cases.map((c) => (
                  <li key={c.farmer_code} className="tabular-nums">
                    {c.farmer_code} · {formatKg(c.potential_kg)}
                  </li>
                ))}
              </ul>
              <form
                className="w-team-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = String(new FormData(e.currentTarget).get("reason")).trim();
                  if (reason)
                    act(JSON.stringify([proposal.id, "REJECT", reason]), (k) =>
                      decide(proposal, "REJECT", reason, k)
                    );
                }}
              >
                <label>
                  Alasan jika menolak
                  <input className="w-input" name="reason" maxLength={250} required />
                </label>
                <div className="g-actions">
                  <button className="g-btn" disabled={busy}>
                    Tolak usulan
                  </button>
                  <button
                    className="g-btn g-primary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      act(proposal.id + "-APPROVE", (k) =>
                        decide(proposal, "APPROVE", "", k)
                      )
                    }
                  >
                    {proposal.mode === "CONTACT"
                      ? "Setujui kontak simulasi"
                      : "Setujui penugasan"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {pollError && (
            <p role="status" className="text-xs text-[#89541a]">
              {pollError}
            </p>
          )}

          {!!displayTrace.length && (
            <details open={pollingAllowed}>
              <summary className="tabular-nums">
                Jejak pemeriksaan · {displayTrace.length} langkah
                {pollingAllowed ? " (memperbarui otomatis)" : ""}
              </summary>
              <ol>
                {displayTrace.map((e) => (
                  <li key={e.seq} className="tabular-nums">
                    <strong>#{e.seq}</strong> · {formatEventTime(e.created_at)} ·{" "}
                    <strong>{e.tool}</strong> · {e.summary} · {e.result_code} ·{" "}
                    {e.duration_ms} ms
                    {e.next_action ? ` · Lanjut: ${e.next_action}` : ""}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      )}

      {!visible.length && (
        <p className="g-panel g-empty">Belum ada tugas untuk ditampilkan.</p>
      )}
      {visible.map((t) => (
        <Case
          key={t.id + "-" + revision}
          task={t}
          manager={manager}
          act={act}
          busy={busy}
        />
      ))}
    </div>
  );
}

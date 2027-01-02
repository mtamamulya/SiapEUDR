"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/types";
import {
  getOrderDetail,
  getOrderEvents,
  getOrderPlans,
  getOrderRun,
  recalculateOrder,
  updateOrderTerms,
} from "@/lib/api";
import { USE_TEAM } from "@/lib/api";
import { formatDateId, formatIdr, formatKg } from "@/lib/format";
import { OrderStatusLabel, Loading } from "@/components/workspace/Common";
import { formatEventTime, type TraceEvent } from "@/lib/trace";
import { useOrderTrace } from "@/lib/use-order-trace";
import {
  canDownloadFinalPackage,
  canExecuteG2,
  classifyRevisionFailure,
  inclusiveDeadlineDays,
  isOrderNotFound,
  plansAreStale,
  uniquePlanStrategies,
  type RevisionFailure,
} from "@/lib/order-detail";
import type { OrderPlans, OrderSnapshot, Run } from "@/lib/api/team";
import { ArrowRight, RefreshCcw } from "lucide-react";

type TabId = "examination" | "options" | "package" | "history";
const TABS: { id: TabId; label: string }[] = [
  { id: "examination", label: "Pemeriksaan" },
  { id: "options", label: "Pilihan" },
  { id: "package", label: "Paket" },
  { id: "history", label: "Riwayat" },
];
const NO_EVENTS: TraceEvent[] = [];

interface Auxiliary {
  key: string;
  plans: OrderPlans | null;
  plansError: unknown;
  events: TraceEvent[] | null;
  eventsError: unknown;
  run: Run | null;
  runError: unknown;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Permintaan belum berhasil.";
}

function OrderNotFound() {
  return (
    <div className="workspace">
      <section className="g-panel g-empty" role="alert">
        <h1>Pesanan tidak ditemukan</h1>
        <p>Pesanan tidak tersedia atau bukan bagian dari koperasi ini.</p>
        <Link href="/pesanan" className="g-btn g-primary">Kembali ke pesanan</Link>
      </section>
    </div>
  );
}

function RevisionNotice({
  failure,
  retry,
  reload,
  busy,
}: {
  failure: RevisionFailure | null;
  retry: (() => void) | null;
  reload: () => void;
  busy: boolean;
}) {
  if (!failure) return null;
  if (failure.kind === "conflict") {
    return (
      <div className="w-alert w-order-notice" role="alert">
        <p>Versi pesanan berubah. Isian tenggat Anda tetap tersimpan; usulan lama tidak boleh dipakai.</p>
        <button type="button" className="g-btn g-primary" disabled={busy} onClick={reload}>
          <RefreshCcw size={16} aria-hidden />
          {busy ? "Memuat versi terbaru…" : "Muat ulang & hitung ulang"}
        </button>
      </div>
    );
  }
  if (failure.kind === "service") {
    return (
      <div className="w-alert w-order-notice" role="alert">
        <p>Layanan tertunda ({failure.status}). Isian tetap tersimpan. {failure.message}</p>
        {retry && (
          <button type="button" className="g-btn g-primary" disabled={busy} onClick={retry}>
            {busy ? "Mencoba…" : "Coba lagi"}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="w-alert w-order-notice" role="alert">
      <p>{failure.message}</p>
      {failure.kind === "invalid" && failure.general.length > 0 && (
        <ul>{failure.general.map((error, index) => <li key={index}>{error}</li>)}</ul>
      )}
    </div>
  );
}

export default function OrderDetail({ orderId }: { orderId: string }) {
  const [snapshot, setSnapshot] = useState<OrderSnapshot | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadedAttempt, setLoadedAttempt] = useState(-1);
  const [activeTab, setActiveTab] = useState<TabId>("examination");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initializedForm = useRef(false);
  const [dueOn, setDueOn] = useState("");
  const [revisionFailure, setRevisionFailure] = useState<RevisionFailure | null>(null);
  const [revisionRetry, setRevisionRetry] = useState<{ value: string; key: string } | null>(null);
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [recalcError, setRecalcError] = useState("");
  const [recalcRetryKey, setRecalcRetryKey] = useState<string | null>(null);
  const [auxAttempt, setAuxAttempt] = useState(0);
  const [aux, setAux] = useState<Auxiliary>({
    key: "",
    plans: null,
    plansError: null,
    events: null,
    eventsError: null,
    run: null,
    runError: null,
  });

  useEffect(() => {
    let live = true;
    getOrderDetail(orderId)
      .then((next) => {
        if (!live) return;
        setSnapshot(next);
        setLoadError(null);
        setLoadedAttempt(loadAttempt);
        if (!initializedForm.current) {
          setDueOn(next.order.due_on);
          initializedForm.current = true;
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setLoadError(error);
          setLoadedAttempt(loadAttempt);
        }
      });
    return () => {
      live = false;
    };
  }, [orderId, loadAttempt]);

  const order = snapshot?.order;
  useEffect(() => {
    if (!order) return;
    let live = true;
    const key = `${order.id}:${order.order_version}:${auxAttempt}`;
    Promise.all([
      getOrderPlans(order).then(
        (plans) => ({ value: plans }),
        (error: unknown) => ({ error })
      ),
      getOrderEvents(order.id).then(
        (events) => ({ value: events }),
        (error: unknown) => ({ error })
      ),
      getOrderRun(order).then(
        (run) => ({ value: run }),
        (error: unknown) => ({ error })
      ),
    ]).then(([plans, events, run]) => {
      if (!live) return;
      setAux({
        key,
        plans: "value" in plans ? plans.value : null,
        plansError: "error" in plans ? plans.error : null,
        events: "value" in events ? events.value : null,
        eventsError: "error" in events ? events.error : null,
        run: "value" in run ? run.value : null,
        runError: "error" in run ? run.error : null,
      });
    });
    return () => {
      live = false;
    };
  }, [order, auxAttempt]);

  const auxKey = snapshot
    ? `${snapshot.order.id}:${snapshot.order.order_version}:${auxAttempt}`
    : "";
  const auxCurrent = aux.key === auxKey;
  const plans = auxCurrent ? aux.plans : null;
  const plansError = auxCurrent ? aux.plansError : null;
  const events = auxCurrent ? aux.events : null;
  const eventsError = auxCurrent ? aux.eventsError : null;
  const run = auxCurrent ? aux.run : null;
  const runError = auxCurrent ? aux.runError : null;
  const { events: trace, error: pollError, polling } = useOrderTrace(
    order?.id ?? "",
    order?.status,
    run?.stage,
    events ?? NO_EVENTS,
    USE_TEAM && activeTab === "examination"
  );

  async function submitRevision(value: string, key: string) {
    if (!snapshot || revisionBusy) return;
    setRevisionBusy(true);
    setRevisionFailure(null);
    setRevisionRetry(null);
    try {
      const updated = await updateOrderTerms(orderId, { due_on: value }, snapshot.etag, key);
      setSnapshot(updated);
      setDueOn(updated.order.due_on);
      setNeedsRecheck(true);
      setRevisionFailure(null);
      setAuxAttempt((attempt) => attempt + 1);
    } catch (error) {
      const failure = classifyRevisionFailure(value, error);
      setRevisionFailure(failure);
      if (failure.kind === "service") setRevisionRetry({ value, key });
    } finally {
      setRevisionBusy(false);
    }
  }

  async function reloadAndRecalculate(key = crypto.randomUUID()) {
    if (!order || recalcBusy || !USE_TEAM) return;
    setRecalcBusy(true);
    setRecalcError("");
    setRecalcRetryKey(null);
    try {
      const latest = await getOrderDetail(orderId);
      if (latest.order.status === "ALLOCATED" || latest.order.status === "PUBLISHED") {
        setSnapshot(latest);
        setNeedsRecheck(false);
        setRecalcError("Pesanan sudah dialokasikan atau diterbitkan; pemeriksaan ulang harus mengikuti alur server.");
        return;
      }
      await recalculateOrder(latest.order, key);
      setSnapshot(latest);
      setNeedsRecheck(false);
      setRevisionFailure(null);
      setAuxAttempt((attempt) => attempt + 1);
    } catch (error) {
      setRecalcError(messageOf(error));
      if (error instanceof ApiError && (error.status === 429 || error.status === 503)) {
        setRecalcRetryKey(key);
      }
      if (error instanceof ApiError && error.status === 409) setNeedsRecheck(true);
    } finally {
      setRecalcBusy(false);
    }
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (currentIndex + 1) % TABS.length;
        break;
      case "ArrowLeft":
        nextIndex = (currentIndex + TABS.length - 1) % TABS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = TABS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setActiveTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  if (loadedAttempt !== loadAttempt) return <Loading label="Memuat detail pesanan" />;
  if (loadError && isOrderNotFound(loadError)) return <OrderNotFound />;
  if (loadError) {
    return (
      <div className="workspace">
        <section className="g-panel g-empty" role="alert">
          <h1>Detail pesanan belum dapat dimuat</h1>
          <p>{messageOf(loadError)}</p>
          <div className="g-actions">
            <button type="button" className="g-btn g-primary" onClick={() => setLoadAttempt((n) => n + 1)}>
              Coba lagi
            </button>
            <Link href="/pesanan" className="g-btn">Kembali ke pesanan</Link>
          </div>
        </section>
      </div>
    );
  }
  if (!snapshot) return <Loading label="Memuat detail pesanan" />;

  const days = inclusiveDeadlineDays(order!.start_on, order!.due_on);
  const isPlanStale =
    needsRecheck ||
    (plans !== null && plansAreStale(plans, order!.order_version)) ||
    (plansError instanceof ApiError && plansError.status === 409);
  const fieldErrors = revisionFailure?.kind === "invalid" ? revisionFailure.fields : {};
  const revisionConflict = revisionFailure?.kind === "conflict";
  const enoughForTarget = Boolean(plans && plans.available_kg >= order!.target_kg);
  const g2Enabled = canExecuteG2(plans?.available_kg ?? 0, order!.target_kg, false);
  const packageEnabled = canDownloadFinalPackage(order!.status, false);

  return (
    <div className="workspace w-order-detail">
      <Link href="/pesanan" className="g-link w-back">← Kembali ke pesanan</Link>
      <header className="g-panel w-order-summary">
        <div className="w-order-summary-title">
          <div>
            <p className="w-caption">ID pesanan · <span className="tabular-nums">{order!.id}</span></p>
            <h1>{order!.buyer_alias}</h1>
          </div>
          <OrderStatusLabel status={order!.status} />
        </div>
        <dl className="w-order-facts">
          <div><dt>Versi aktif</dt><dd className="tabular-nums">v{snapshot.version}</dd></div>
          <div><dt>Target</dt><dd className="tabular-nums">{formatKg(order!.target_kg)}</dd></div>
          <div><dt>Anggaran</dt><dd className="tabular-nums">{order!.budget_idr === null ? "Belum tersedia" : formatIdr(order!.budget_idr)}</dd></div>
          <div>
            <dt>Tenggat aktif</dt>
            <dd className="tabular-nums">
              {formatDateId(order!.start_on)} → {formatDateId(order!.due_on)}
              {days !== null && <small>{days} hari termasuk hari mulai</small>}
            </dd>
          </div>
        </dl>
        <Link className="g-btn g-primary w-order-next" href={"/tugas?order=" + encodeURIComponent(order!.id)}>
          Buka tindak lanjut pesanan <ArrowRight size={17} aria-hidden />
        </Link>
      </header>

      <div className="w-order-tabs" role="tablist" aria-label="Detail pesanan">
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => { tabRefs.current[index] = element; }}
            id={"order-tab-" + tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={"order-panel-" + tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => moveTab(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section
        id="order-panel-examination"
        role="tabpanel"
        aria-labelledby="order-tab-examination"
        tabIndex={0}
        hidden={activeTab !== "examination"}
        className="g-panel w-order-panel"
      >
        <h2>Pemeriksaan pesanan</h2>
        {(needsRecheck || isPlanStale) && (
          <p className="w-alert" role="status">
            Hasil pemeriksaan atau usulan sebelumnya sudah usang. Periksa ulang sebelum mengambil keputusan.
          </p>
        )}
        {revisionFailure && (
          <RevisionNotice
            failure={revisionFailure}
            retry={revisionRetry ? () => void submitRevision(revisionRetry.value, revisionRetry.key) : null}
            reload={() => void reloadAndRecalculate()}
            busy={recalcBusy || revisionBusy}
          />
        )}
        <section className="w-order-revision" aria-labelledby="due-date-heading">
          <div>
            <h3 id="due-date-heading">Revisi tenggat</h3>
            <p>Perubahan dikirim ke server dengan versi aktif. Pemeriksaan dan izin lama perlu ditinjau ulang.</p>
          </div>
          <form
            className="w-order-revision-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!USE_TEAM || !dueOn || dueOn === order!.due_on || revisionBusy || revisionConflict) return;
              void submitRevision(dueOn, crypto.randomUUID());
            }}
          >
            <label htmlFor="order-due-on">Tenggat baru</label>
            <input
              id="order-due-on"
              type="date"
              className="w-input tabular-nums"
              min={order!.start_on}
              value={dueOn}
              disabled={!USE_TEAM || revisionBusy || revisionConflict}
              aria-invalid={Boolean(fieldErrors.due_on)}
              aria-describedby={fieldErrors.due_on ? "order-due-error" : undefined}
              onChange={(event) => {
                setDueOn(event.target.value);
                setRevisionFailure(null);
                setRevisionRetry(null);
              }}
            />
            {fieldErrors.due_on && (
              <p id="order-due-error" className="w-invalid" role="alert">{fieldErrors.due_on}</p>
            )}
            {!USE_TEAM && <p className="w-muted">Revisi syarat hanya tersedia melalui API tim.</p>}
            <button
              type="submit"
              className="g-btn g-primary"
              disabled={!USE_TEAM || revisionBusy || revisionConflict || !dueOn || dueOn === order!.due_on}
            >
              {revisionBusy ? "Menyimpan…" : "Simpan tenggat"}
            </button>
          </form>
        </section>
        {recalcError && (
          <div className="w-alert w-order-notice" role="alert">
            <p>{recalcError}</p>
            {recalcRetryKey && (
              <button type="button" className="g-btn g-primary" disabled={recalcBusy}
                onClick={() => void reloadAndRecalculate(recalcRetryKey)}>
                {recalcBusy ? "Mencoba…" : "Coba hitung ulang"}
              </button>
            )}
          </div>
        )}
        <section className="w-order-trace" aria-labelledby="order-trace-heading">
          <div className="w-order-section-heading">
            <div>
              <h3 id="order-trace-heading">Jejak pemeriksaan</h3>
              <p>{polling ? "Memperbarui otomatis tiap 2 detik saat proses aktif." : "Event berasal dari server; waktu ditampilkan dalam WIB."}</p>
            </div>
            <Link className="g-btn" href={"/tugas?order=" + encodeURIComponent(order!.id)}>Buka tugas G1</Link>
          </div>
          {pollError && <p className="w-alert" role="status">{pollError}</p>}
          {eventsError !== null && <p className="w-muted" role="status">Jejak server belum dapat dimuat: {messageOf(eventsError)}</p>}
          {trace.length ? (
            <ol className="w-order-events">
              {trace.map((event) => (
                <li key={event.seq}>
                  <span className="tabular-nums">#{event.seq} · {formatEventTime(event.created_at)}</span>
                  <strong>{event.tool} · {event.result_code}</strong>
                  <p>{event.summary}</p>
                  {event.next_action && <small>Langkah berikutnya: {event.next_action}</small>}
                </li>
              ))}
            </ol>
          ) : eventsError === null && (
            <p className="g-empty w-order-empty" role="status">
              {USE_TEAM ? "Belum ada jejak event server untuk pesanan ini." : "Jejak server tersedia saat terhubung ke API tim."}
            </p>
          )}
        </section>
      </section>

      <section
        id="order-panel-options"
        role="tabpanel"
        aria-labelledby="order-tab-options"
        tabIndex={0}
        hidden={activeTab !== "options"}
        className="g-panel w-order-panel"
      >
        <div className="w-order-section-heading">
          <div>
            <h2>Pilihan lot · fondasi G2</h2>
            <p>Opsi dan metrik berikut dibaca dari rencana server, bukan dihitung di browser.</p>
          </div>
          <button type="button" className="g-btn" disabled={!USE_TEAM || recalcBusy || order!.status === "ALLOCATED" || order!.status === "PUBLISHED"}
            onClick={() => void reloadAndRecalculate()}>
            <RefreshCcw size={16} aria-hidden />
            {recalcBusy ? "Memeriksa…" : "Muat ulang & hitung ulang"}
          </button>
        </div>
        {isPlanStale && <p className="w-alert" role="alert"><strong>Hasil usang.</strong> Versi pesanan atau snapshot rencana berbeda dari versi aktif.</p>}
        {!auxCurrent && <p role="status" className="w-muted">Memuat rencana dari server…</p>}
        {!USE_TEAM && <p className="w-alert">Rencana lot aktual hanya tersedia melalui API tim.</p>}
        {plansError instanceof ApiError && plansError.status === 404 && (
          <p className="g-empty w-order-empty" role="status">Belum ada hasil rencana dari server. Jalankan pemeriksaan pesanan terlebih dahulu.</p>
        )}
        {plansError instanceof ApiError && plansError.status !== 404 && plansError.status !== 409 && (
          <p className="w-alert" role="alert">Rencana belum dapat dimuat: {messageOf(plansError)}</p>
        )}
        {plans && (
          <>
            <div className="w-order-plan-summary">
              <p>Stok yang lolos penyaringan: <strong className="tabular-nums">{formatKg(plans.available_kg)}</strong></p>
              <p>Kekurangan terhadap target: <strong className="tabular-nums">{formatKg(plans.shortfall_kg)}</strong></p>
              {plans.reason && <p>{plans.reason}</p>}
            </div>
            {plans.plans.length ? (
              <div className="w-order-plan-grid">
                {plans.plans.slice(0, 3).map((plan) => (
                  <article className="w-order-plan" key={plan.id}>
                    <h3>
                      {uniquePlanStrategies(plan.strategies).map((strategy) => (
                        <span className="g-status" key={strategy}>{strategy}</span>
                      ))}
                    </h3>
                    <dl>
                      <div><dt>Volume</dt><dd className="tabular-nums">{formatKg(plan.kg)}</dd></div>
                      <div><dt>Biaya</dt><dd className="tabular-nums">{formatIdr(plan.cost_idr)}</dd></div>
                      <div><dt>Petani unik</dt><dd className="tabular-nums">{plan.farmer_count}</dd></div>
                      <div><dt>Siap</dt><dd className="tabular-nums">{formatDateId(plan.ready_on)}</dd></div>
                    </dl>
                    <p className="w-muted">{plan.lot_ids.length} lot dipilih oleh rencana server.</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="g-empty w-order-empty" role="status">Server belum mengembalikan opsi lot.</p>
            )}
          </>
        )}
        <button type="button" className="g-btn" disabled={!g2Enabled} aria-describedby="g2-waiting">
          Persetujuan G2
        </button>
        {!enoughForTarget && plans && <p className="w-muted">Stok yang tersedia dari rencana server masih di bawah target pesanan.</p>}
        <p id="g2-waiting" className="w-alert">
          Eksekusi persetujuan G2 dan penguncian stok menunggu endpoint B04 di backend.
        </p>
      </section>

      <section
        id="order-panel-package"
        role="tabpanel"
        aria-labelledby="order-tab-package"
        tabIndex={0}
        hidden={activeTab !== "package"}
        className="g-panel w-order-panel"
      >
        <h2>Paket pembeli · fondasi G3</h2>
        <p>Pratinjau PDF/GeoJSON, eksekusi G3, dan pelepasan alokasi menunggu endpoint B04 di backend.</p>
        {order!.status === "PUBLISHED"
          ? <p className="w-alert">Server menyatakan PUBLISHED, tetapi endpoint paket final belum tersedia. Tidak ada unduhan yang dibuat.</p>
          : <p className="w-muted">Unduhan final hanya dapat dipertimbangkan setelah status server PUBLISHED dan endpoint paket tersedia.</p>}
        <button type="button" className="g-btn" disabled={!packageEnabled}>Unduh paket final</button>
        <p className="w-alert">Endpoint <code>POST /allocations/{"{id}"}/release</code> belum tersedia; pelepasan alokasi tidak dapat dilakukan dari web.</p>
      </section>

      <section
        id="order-panel-history"
        role="tabpanel"
        aria-labelledby="order-tab-history"
        tabIndex={0}
        hidden={activeTab !== "history"}
        className="g-panel w-order-panel"
      >
        <h2>Riwayat pesanan</h2>
        <p>Menampilkan event pesanan yang tersedia dari server, berurutan berdasarkan nomor event.</p>
        {eventsError !== null && <p className="w-muted" role="status">Riwayat belum dapat dimuat: {messageOf(eventsError)}</p>}
        {events?.length ? (
          <ol className="w-order-events">
            {events.map((event) => (
              <li key={event.seq}>
                <span className="tabular-nums">#{event.seq} · {formatEventTime(event.created_at)}</span>
                <strong>{event.tool} · {event.result_code}</strong>
                <p>{event.summary}</p>
                {event.next_action && <small>Langkah berikutnya: {event.next_action}</small>}
              </li>
            ))}
          </ol>
        ) : eventsError === null && (
          <p className="g-empty w-order-empty" role="status">
            {USE_TEAM ? "Belum ada riwayat event server untuk pesanan ini." : "Riwayat server tersedia saat terhubung ke API tim."}
          </p>
        )}
        {runError !== null && <p className="w-muted" role="status">Status pemeriksaan: {messageOf(runError)}</p>}
        <p className="w-muted">Endpoint riwayat audit perubahan versi terpisah belum tersedia; versi aktif saat ini v{snapshot.version}.</p>
      </section>
    </div>
  );
}

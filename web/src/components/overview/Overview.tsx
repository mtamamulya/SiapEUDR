"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { AGENT_LAB } from "@/lib/api/http-client";
import { Sparkles } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Download,
  Files,
  Landmark,
  Plus,
  RefreshCcw,
  UserRoundCheck,
} from "lucide-react";
import { approvalSummary } from "@/lib/approval-summary";
import { getActiveApprovals, getInventory, getOrders, getTasks, IS_DEMO_MODE, USE_LOCAL_MAP, USE_TEAM, type WaitingTask } from "@/lib/api";
import type { Approval, LotItem, Order, StockSummary } from "@/lib/types";
import { formatDateId, formatKg, ORDER_STATUS_LABEL } from "@/lib/format";
import { downloadReport } from "@/lib/download";
import { overviewReport } from "@/components/overview/reports";
import { StockPanel, OrderPanel } from "./Panels";
import { FollowUp, Review, Sheet, LotDetails } from "./FollowUp";
import { readiness, destination, quantity, total } from "./shared";

type ViewData = { summary: StockSummary; items: LotItem[]; orders: Order[]; approvals: Approval[] };

export function OverviewLoading() {
  return (
    <div className="g-loader" role="status">
      <span className="sr-only">Memuat ringkasan</span>
      <div />
      <div />
      <div />
    </div>
  );
}

export default function Overview() {
  const user = useSession();
  const [data, setData] = useState<ViewData>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const [tasksState, setTasksState] = useState<{
    attempt: number;
    tasks?: WaitingTask[];
    failed: boolean;
  }>({ attempt: -1, failed: false });
  const [tasksAttempt, retryTasks] = useState(0);
  const params = useSearchParams();
  const router = useRouter();
  const [lot, setLot] = useState<LotItem>();
  const [pick, setPick] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([getInventory(), getOrders(), getActiveApprovals()])
      .then(([inventory, orders, approvals]) => {
        if (live) setData({ ...inventory, orders, approvals });
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!user || user.role !== "MANAGER") return;
    let live = true;
    getTasks()
      .then((tasks) => {
        if (live) setTasksState({ attempt: tasksAttempt, tasks, failed: false });
      })
      .catch(() => {
        if (live) setTasksState({ attempt: tasksAttempt, failed: true });
      });
    return () => {
      live = false;
    };
  }, [user, tasksAttempt]);

  if (error)
    return (
      <section className="g-empty" role="alert">
        <h1>Ringkasan belum dapat dimuat</h1>
        <p>Periksa koneksi ke layanan koperasi lalu coba lagi.</p>
        <button
          className="g-btn g-primary"
          onClick={() => {
            setError(false);
            retry((n) => n + 1);
          }}
        >
          <RefreshCcw /> Coba lagi
        </button>
      </section>
    );
  if (!data) return <OverviewLoading />;
  const { items, summary, orders, approvals } = data;
  const selected = orders.find((o) => o.id === params.get("order"));
  const { activeOrder, activeG1: review, unresolved } = approvalSummary(selected ? [selected] : orders,
    selected ? approvals.filter((a) => a.order_id === selected.id) : approvals);
  const order = activeOrder ?? undefined;
  const pending = approvals.find((a) => a.active && a.order_id === order?.id);
  const { target, available, shortage, percent, candidates } = readiness(order, items);
  const count = new Set(candidates.map((l) => l.farmer_code)).size;
  const orderURL = (o: Order) => "/?order=" + encodeURIComponent(o.id);
  function exportOverview() {
    downloadReport("ringkasan", ...overviewReport(summary, order, { available, shortage }));
  }

  return (
    <div className="overview">
      <header className="g-heading">
        <div>
          <h1>Ringkasan</h1>
          <p>
            <Landmark size={16} aria-hidden /> {user?.cooperative_name}
          </p>
        </div>
        <div className="g-actions">
          <button
            className="g-btn g-download"
            onClick={exportOverview}
            title="Unduh ringkasan internal (Excel .xlsx)"
            aria-label="Unduh ringkasan Excel"
          >
            <Download />
            <span>Unduh ringkasan</span>
          </button>
          <Link className="g-btn g-primary" href="/pesanan/baru">
            <Plus />
            Buat pesanan
          </Link>
        </div>
      </header>
      <div className="g-board">
        <section className="g-panel g-feature" aria-labelledby="current-heading">
          {order ? (
            <>
              <div className="g-scenery">
                <div className="g-delivery">
                  <button
                    className="g-switch"
                    onClick={() => setPick(true)}
                    aria-label={"Pilih pesanan, saat ini " + order.buyer_alias}
                  >
                    {order.country === "DE" && <i className="g-flag" aria-hidden />}
                    <strong>{order.buyer_alias}</strong>
                    <ChevronDown size={15} />
                  </button>
                  <span>{destination(order.country)}</span>
                </div>
                <div className="g-progress">
                  <h2 id="current-heading">Kesiapan pesanan</h2>
                  <div className="g-kg">
                    <b>{quantity(Math.min(available, target))}</b> <span>/ {formatKg(target)}</span>
                  </div>
                  <div className="g-progress-line">
                    <div
                      role="progressbar"
                      aria-label="Perbandingan stok siap dengan target pesanan"
                      aria-valuenow={percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div style={{ width: percent + "%" }} />
                    </div>
                    <strong>{percent}%</strong>
                  </div>
                </div>
                <div className="g-deadline">
                  <strong>{shortage > 0 ? "Kurang " + formatKg(shortage) : "Volume cukup"}</strong>
                  <span>
                    <CalendarDays size={16} aria-hidden />
                    Tenggat {formatDateId(order.due_on)}
                  </span>
                </div>
              </div>
              {AGENT_LAB ? <div className="g-decision">
                <div className="g-caseicon"><Sparkles /></div>
                <div className="g-casecopy">
                  <strong>{pending ? "Asisten AI menunggu keputusan " + pending.gate : "Asisten AI · " + ORDER_STATUS_LABEL[order.status]}</strong>
                  <span>{review ? "Tinjau bukti yang kurang dan usulan agen." : pending?.summary ?? "Lihat aktivitas dan langkah berikutnya."}</span>
                </div>
                <Link className="g-btn g-primary" href="/agen">Buka asisten <ArrowRight /></Link>
              </div> : <div className="g-decision">
                <div className="g-caseicon">{review ? <Files /> : <UserRoundCheck />}</div>
                <div className="g-casecopy">
                  <strong>
                    {review
                      ? IS_DEMO_MODE && count
                        ? count + " petani perlu melengkapi bukti"
                        : "Tinjau usulan tindak lanjut"
                      : ORDER_STATUS_LABEL[order.status]}
                  </strong>
                  <span>
                    {review
                      ? IS_DEMO_MODE && count
                        ? "Potensi tambahan " + formatKg(total(candidates)) + " setelah validasi"
                        : review.summary
                      : order.budget_idr === null
                        ? "Anggaran belum diisi."
                        : unresolved ? "Cocokkan ulang draf G1 dengan pesanan." : "Belum ada usulan G1 yang menunggu."}
                  </span>
                </div>
                {review ? (
                  <button
                    className="g-btn g-primary"
                    onClick={() =>
                      router.replace(orderURL(order) + "&review=" + encodeURIComponent(review.id), {
                        scroll: false,
                      })
                    }
                  >
                    Tinjau usulan <ArrowRight />
                  </button>
                ) : (
                  <Link href={USE_TEAM ? "/tugas?order=" + encodeURIComponent(order.id) : "/pesanan"} className="g-btn">
                    {USE_TEAM ? "Periksa pesanan" : "Lihat pesanan"}
                    <ArrowRight />
                  </Link>
                )}
              </div>}
            </>
          ) : (
            <div className="g-empty">
              <ClipboardList />
              <h2 id="current-heading">Belum ada pesanan</h2>
              <Link href="/pesanan/baru" className="g-btn g-primary">
                Buat pesanan pertama
              </Link>
            </div>
          )}
        </section>
        <StockPanel stock={summary} lots={items} />
        <FollowUp lots={items} onInspect={setLot} />
        {order && <OrderPanel order={order} onSelect={() => setPick(true)} />}
      </div>
      <section className="g-panel w-waiting-tasks" aria-labelledby="waiting-tasks-heading">
        <div>
          <h2 id="waiting-tasks-heading">Tugas menunggu</h2>
          <p>Daftar tugas aktif dari data demo atau API koperasi.</p>
        </div>
        <div className="w-waiting-tasks-result">
          {tasksState.attempt === tasksAttempt && tasksState.failed ? (
            <>
              <p role="alert">Data tugas menunggu belum dapat dimuat. Ringkasan stok tetap tersedia.</p>
              <button type="button" className="g-btn" onClick={() => retryTasks((n) => n + 1)}>
                Coba muat tugas
              </button>
            </>
          ) : tasksState.attempt !== tasksAttempt ? (
            <p role="status">Memuat daftar tugas…</p>
          ) : tasksState.tasks?.length ? (
            <p role="status" className="tabular-nums">
              <strong>{tasksState.tasks.length}</strong> tugas terbuka atau menunggu tinjauan
              {tasksState.tasks.some((task) => task.status === "PENDING_REVIEW") && (
                <> · {tasksState.tasks.filter((task) => task.status === "PENDING_REVIEW").length} menunggu tinjauan</>
              )}
            </p>
          ) : (
            <p role="status">Belum ada tugas terbuka atau menunggu tinjauan. Tugas lapangan muncul setelah G1 disetujui.</p>
          )}
          <Link className="g-btn g-primary" href="/tugas">
            Buka tugas <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      </section>
      <footer className="g-foot">
        Hasil penyaringan awal perlu diverifikasi oleh pengurus koperasi.
      </footer>
      {pick && (
        <Sheet title="Pilih pesanan" close={() => setPick(false)}>
          <p className="g-desc">Pilih pesanan untuk melihat kesiapan stok dan usulan yang terkait.</p>
          <div className="g-choices">
            {orders.map((o) => (
              <button
                key={o.id}
                onClick={() => {
                  router.replace(orderURL(o), { scroll: false });
                  setPick(false);
                }}
                aria-pressed={order.id === o.id}
              >
                <span>
                  <b>
                    {o.buyer_alias} · {destination(o.country)}
                  </b>
                  <small>
                    {formatDateId(o.due_on)} · {ORDER_STATUS_LABEL[o.status]}
                  </small>
                </span>
                <strong>{formatKg(o.target_kg)}</strong>
              </button>
            ))}
          </div>
          <Link className="g-btn" href="/pesanan/baru">
            <Plus />
            Buat pesanan
          </Link>
        </Sheet>
      )}
      {!AGENT_LAB && review && params.get("review") === review.id && (
        <Review
          approval={review}
          lots={USE_LOCAL_MAP ? candidates : []}
          order={order}
          shortage={shortage}
          close={() => router.replace(orderURL(order), { scroll: false })}
        />
      )}
      {lot && <LotDetails lot={lot} close={() => setLot(undefined)} />}
    </div>
  );
}

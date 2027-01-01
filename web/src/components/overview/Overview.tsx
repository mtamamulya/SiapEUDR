"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
import { getActiveApprovals, getInventory, getOrders, IS_DEMO_MODE } from "@/lib/api";
import type { Approval, LotItem, Order, StockSummary } from "@/lib/types";
import { formatDateId, formatKg, ORDER_STATUS_LABEL } from "@/lib/format";
import { STOCK_GROUPS } from "@/lib/stock-labels";
import { StockPanel, OrderPanel } from "./Panels";
import { FollowUp, Review, Sheet, LotDetails } from "./FollowUp";
import { destination, downloadSheet, labels, quantity, total } from "./shared";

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
  const [data, setData] = useState<ViewData>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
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
  const order = orders.find((o) => o.id === params.get("order")) ?? orders[0];
  const review = order && approvals.find((a) => a.order_id === order.id && a.gate === "G1" && a.active);
  const target = order?.target_kg ?? 0;
  // Stok koperasi dan volume siap sebelum tenggat dapat berbeda.
  const available = order
    ? total(items.filter((l) => l.group === "ready" && l.ready_on <= order.due_on))
    : 0;
  const shortage = Math.max(0, target - available);
  const percent = target > 0 ? Math.min(100, Math.floor((100 * available) / target)) : 0;
  const candidates = items
    .filter(
      (row) =>
        row.group === "missing" && row.geo_status === "CLEAR" && order && row.ready_on <= order.due_on,
    )
    .sort((a, b) => b.weight_kg - a.weight_kg || a.lot_code.localeCompare(b.lot_code));
  const count = new Set(candidates.map((l) => l.farmer_code)).size;
  const orderURL = (o: Order) => "/?order=" + encodeURIComponent(o.id);
  function exportOverview() {
    const rows: (string | number)[][] = [
      ["SiapEUDR", IS_DEMO_MODE ? "Simulasi internal" : "Ringkasan internal"],
      ["Status stok", "Berat (kg)"],
      ...STOCK_GROUPS.map((g) => [labels[g], summary[g]]),
      ["Total", summary.total],
    ];
    if (order)
      rows.push(
        [],
        [
          "Pembeli",
          "Target (kg)",
          "Siap hingga tenggat (kg)",
          "Kekurangan awal (kg)",
          "Tenggat",
          "Anggaran (Rp)",
          "Status",
        ],
        [
          order.buyer_alias,
          target,
          available,
          shortage,
          order.due_on,
          order.budget_idr ?? "Belum diisi",
          ORDER_STATUS_LABEL[order.status],
        ],
      );
    downloadSheet("SiapEUDR-ringkasan", rows);
  }

  return (
    <div className="overview">
      <header className="g-heading">
        <div>
          <h1>Ringkasan</h1>
          <p>
            <Landmark size={16} aria-hidden /> Koperasi Arabika Gayo
          </p>
        </div>
        <div className="g-actions">
          <button
            className="g-btn g-download"
            onClick={exportOverview}
            title="Unduh ringkasan internal (CSV)"
            aria-label="Unduh ringkasan CSV"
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
              <div className="g-decision">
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
                        : "Belum ada usulan G1 yang menunggu."}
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
                  <Link href="/pesanan" className="g-btn">
                    Lihat pesanan
                    <ArrowRight />
                  </Link>
                )}
              </div>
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
      {review && params.get("review") === review.id && (
        <Review
          approval={review}
          lots={candidates}
          order={order}
          shortage={shortage}
          close={() => router.replace(orderURL(order), { scroll: false })}
        />
      )}
      {lot && <LotDetails lot={lot} close={() => setLot(undefined)} />}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Download,
  Files,
  Globe2,
  Landmark,
  Plus,
  PackageOpen,
  SlidersHorizontal,
} from "lucide-react";
import { approvalSummary } from "@/lib/approval-summary";
import { getOrders, getActiveApprovals, getLots } from "@/lib/api";
import { formatDateId, formatIdr, formatKg, ORDER_STATUS_LABEL, PRIORITY_LABEL } from "@/lib/format";
import type { Order, Approval, LotItem, OrderStatus } from "@/lib/types";
import { coffee, destination, readiness, quantity, downloadSheet } from "@/components/overview/shared";
import { DestinationMap } from "@/components/overview/Panels";
import {
  Heading,
  Loading,
  Unavailable,
  SearchBox,
  OrderStatusLabel,
  useResource,
} from "@/components/workspace/Common";

async function loadOrders() {
  const [orders, lots, approvals] = await Promise.all([
    getOrders(),
    getLots().catch(() => null),
    getActiveApprovals().catch(() => null),
  ]);
  return { orders, lots, approvals };
}

function OrderRecord({
  order,
  lots,
  approval,
}: {
  order: Order;
  lots: LotItem[] | null;
  approval?: Approval;
}) {
  const { target, available, shortage, percent, candidates } = readiness(order, lots ?? []);
  const url = "/?order=" + encodeURIComponent(order.id);
  const enough = shortage === 0;
  return (
    <article className="g-panel w-order" aria-label={"Pesanan " + order.buyer_alias}>
      <header className="g-flex w-blockhead">
        <div className="w-ordername">
          {order.country === "DE" ? <i className="g-flag" aria-hidden /> : <Globe2 size={21} />}
          <h2>{order.buyer_alias}</h2>
          <span>{destination(order.country)}</span>
        </div>
        <OrderStatusLabel status={order.status} />
      </header>
      <div className="w-manifest">
        <div className="w-fulfil">
          <div className="g-flex">
            <h3>Kesiapan pesanan</h3>
            <span className="w-caption">
              <CalendarDays size={16} />
              Tenggat {formatDateId(order.due_on)}
            </span>
          </div>
          {lots ? (
            <>
              <div className="w-vol">
                <b>{quantity(Math.min(available, target))}</b> / {formatKg(target)}
              </div>
              <div className="g-progress-line">
                <div
                  role="progressbar"
                  aria-label="Volume yang siap hingga tenggat"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div style={{ width: percent + "%" }} />
                </div>
                <strong>{percent}%</strong>
              </div>
              <p className={enough ? "w-enough" : "w-short"}>
                {enough ? "Volume cukup" : "Kurang " + formatKg(shortage)}
              </p>
            </>
          ) : (
            <p>Volume siap belum dapat dihitung.</p>
          )}
          <dl className="w-spec">
            <div>
              <dt>Komoditas</dt>
              <dd>{coffee(order)}</dd>
            </div>
            <div>
              <dt>Anggaran</dt>
              <dd>{order.budget_idr === null ? "Belum diisi" : formatIdr(order.budget_idr)}</dd>
            </div>
            <div>
              <dt>Mulai</dt>
              <dd>{formatDateId(order.start_on)}</dd>
            </div>
            <div>
              <dt>Strategi</dt>
              <dd>{PRIORITY_LABEL[order.priority].split(" (")[0]}</dd>
            </div>
          </dl>
        </div>
        <div className="w-route">
          <DestinationMap country={order.country} />
        </div>
      </div>
      <footer className="g-decision">
        <div className="g-caseicon">{approval ? <Files /> : <PackageOpen />}</div>
        <div className="g-casecopy">
          <strong>
            {approval
              ? "Menunggu persetujuan pengurus · G1"
              : order.budget_idr == null
                ? "Anggaran perlu dilengkapi"
                : ORDER_STATUS_LABEL[order.status]}
          </strong>
          <span>
            {approval
              ? approval.summary
              : "Versi " +
                order.order_version +
                " · " +
                order.buyer_alias +
                " · " +
                formatKg(order.target_kg)}
          </span>
        </div>
        <Link
          className={"g-btn" + (approval ? " g-primary" : "")}
          href={approval ? url + "&review=" + encodeURIComponent(approval.id) : url}
        >
          {approval ? "Tinjau usulan" : "Buka ringkasan"}
          <ArrowRight />
        </Link>
      </footer>
      {approval && (
        <div className="w-ordersub">
          <span>
            Versi {order.order_version}
            {lots && " · " + candidates.length + " lot perlu bukti"}
          </span>
          <Link className="g-link" href={url}>
            Buka ringkasan <ArrowRight size={15} />
          </Link>
        </div>
      )}
    </article>
  );
}

export default function OrdersPage() {
  const user = useSession();
  const { data, failed, retry } = useResource(loadOrders);
  const [query, setQuery] = useState("");
  const [status, filter] = useState("");
  if (failed) return <Unavailable message="Pesanan belum dapat dimuat" retry={retry} />;
  if (!data) return <Loading label="Memuat pesanan" />;
  const { orders, lots, approvals } = data;
  const shown = orders.filter(
    (o) =>
      (!status || o.status === status) &&
      [o.buyer_alias, o.country, destination(o.country), o.commodity]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function exportOrders() {
    downloadSheet("SiapEUDR-pesanan", [
      [
        "Pembeli",
        "Negara",
        "Komoditas",
        "Mutu",
        "Target (kg)",
        "Kekurangan (kg)",
        "Anggaran (Rp)",
        "Tenggat",
        "Status",
        "Versi",
      ],
      ...shown.map((o) => [
        o.buyer_alias,
        destination(o.country),
        o.commodity,
        o.grade,
        o.target_kg,
        lots ? readiness(o, lots).shortage : "",
        o.budget_idr ?? "",
        o.due_on,
        ORDER_STATUS_LABEL[o.status],
        o.order_version,
      ]),
    ]);
  }
  return (
    <div className="workspace">
      <Heading
        title="Pesanan"
        subtitle={
          <>
            <Landmark size={16} />
            {user?.cooperative_name}
          </>
        }
        actions={
          <>
            <button
              className="g-btn g-download"
              disabled={!shown.length}
              onClick={exportOrders}
              aria-label="Unduh daftar pesanan"
              title="Unduh daftar pesanan (CSV)"
            >
              <Download />
              <span>Unduh daftar</span>
            </button>
            <Link className="g-btn g-primary" href="/pesanan/baru">
              <Plus />
              Buat pesanan
            </Link>
          </>
        }
      />
      {(!lots || !approvals) && (
        <div className="w-alert g-flex" role="alert">
          Data {!lots ? "stok" : "persetujuan"} belum tersedia.
          <button className="g-link" onClick={retry}>
            Coba lagi
          </button>
        </div>
      )}
      {!!orders.length && (
        <div className="g-flex w-tools">
          <h2>
            Semua pesanan <small>{shown.length}</small>
          </h2>
          <div className="g-filter">
            <SearchBox label="Cari pesanan" value={query} onChange={setQuery} />
            <label className="g-select">
              <SlidersHorizontal size={16} />
              <select
                aria-label="Filter status pesanan"
                value={status}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">Semua status</option>
                {Array.from(new Set(orders.map((o) => o.status))).map((s: OrderStatus) => (
                  <option key={s} value={s}>
                    {ORDER_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
      {!shown.length && (
        <section className="g-empty g-panel">
          <PackageOpen size={30} />
          <h2>{orders.length ? "Tidak ada pesanan yang cocok" : "Belum ada pesanan"}</h2>
          {orders.length > 0 ? (
            <button
              className="g-btn"
              onClick={() => {
                filter("");
                setQuery("");
              }}
            >
              Hapus filter
            </button>
          ) : (
            <Link className="g-link" href="/pesanan/baru">
              Buat pesanan pertama <ArrowRight size={16} />
            </Link>
          )}
        </section>
      )}
      {shown.map((o) => (
        <OrderRecord
          key={o.id}
          order={o}
          lots={lots}
          approval={approvalSummary([o], approvals ?? []).activeG1 ?? undefined}
        />
      ))}
      {shown.length > 0 && (
        <p className="g-foot">
          Perhitungan tiap pesanan menggunakan stok yang siap hingga tenggat. Stok baru dikunci saat
          alokasi disetujui.
        </p>
      )}
    </div>
  );
}

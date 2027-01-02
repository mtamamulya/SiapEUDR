import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  FileSearch,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "@/components/ikon";
import type { Order, Approval, LotItem } from "@/lib/types";
import { formatDateId, formatKg } from "@/lib/format";
import { EVIDENCE_STATUS_LABEL } from "@/lib/stock-labels";
import { labels, total } from "./shared";
import { downloadReport } from "@/lib/download";
import { reviewReport } from "@/components/overview/reports";

export function Sheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [leaving, setLeaving] = useState(false);
  function leave() {
    if (leaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return close();
    setLeaving(true);
    window.setTimeout(close, 200);
  }
  useEffect(() => {
    const el = ref.current!;
    const prior = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (prior instanceof HTMLElement) prior.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"g-dialog" + (leaving ? " is-leaving" : "")}
      aria-labelledby="panel-title"
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onClick={(e) => {
        if (e.target === ref.current) leave();
      }}
    >
      <div className="g-dialog-body">
        <header className="g-flex">
          <h2 id="panel-title">{title}</h2>
          <button className="g-icon" aria-label="Tutup panel" onClick={leave}>
            <X size={21} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function LotDetails({ lot, close }: { lot: LotItem; close: () => void }) {
  return (
    <Sheet title={"Lot " + lot.lot_code} close={close}>
      <span data-group={lot.group} className="g-status">
        <i />
        {labels[lot.group]}
      </span>
      <p className="g-desc">
        {lot.hold_reason || "Periksa data kebun dan status dokumen sebelum menentukan alokasi."}
      </p>
      <dl className="g-rows">
        <div>
          <dt>Kode petani</dt>
          <dd>{lot.farmer_code}</dd>
        </div>
        <div>
          <dt>Kode kebun</dt>
          <dd>{lot.plot_code}</dd>
        </div>
        <div>
          <dt>Berat</dt>
          <dd>{formatKg(lot.weight_kg)}</dd>
        </div>
        <div>
          <dt>Bukti asal</dt>
          <dd>{EVIDENCE_STATUS_LABEL[lot.evidence_status]}</dd>
        </div>
        <div>
          <dt>Tanggal siap fisik</dt>
          <dd>{formatDateId(lot.ready_on)}</dd>
        </div>
        <div>
          <dt>Pemeriksaan peta</dt>
          <dd>
            {lot.geo_status === "CLEAR"
              ? "Tanpa sinyal tahan"
              : lot.geo_status === "REVIEW"
                ? "Perlu tinjauan"
                : "Cakupan terbatas"}
          </dd>
        </div>
      </dl>
      <Link className="g-btn g-primary" href={"/kebun/" + encodeURIComponent(lot.plot_code)}>
        Buka detail kebun <ArrowRight />
      </Link>
    </Sheet>
  );
}

export function Review({
  approval,
  lots,
  order,
  shortage,
  close,
}: {
  approval: Approval;
  lots: LotItem[];
  order: Order;
  shortage: number;
  close: () => void;
}) {
  const [marked, setMarked] = useState(() => lots.map((l) => l.id));
  const chosen = lots.filter((l) => marked.includes(l.id));
  const delta = shortage - total(chosen);
  function exportList() {
    downloadReport("daftar-tinjauan", reviewReport(chosen, order, approval));
  }
  return (
    <Sheet title="Tinjau usulan" close={close}>
      <p className="g-sub">
        {order.buyer_alias} · {formatDateId(approval.due_on)} · {approval.gate}
      </p>
      <p className="g-desc">
        {approval.summary}. {lots.length > 0 && "Pilih lot untuk menyusun daftar tinjauan."} Stok siap
        hanya bertambah setelah pengurus memvalidasi bukti.
      </p>
      {lots.length > 0 && (
        <>
          <div className="g-balance" aria-live="polite">
            <div>
              <span>Kekurangan</span>
              <strong>{formatKg(shortage)}</strong>
            </div>
            <div>
              <span>Potensi tambahan</span>
              <strong>{formatKg(total(chosen))}</strong>
            </div>
          </div>
          <p className="g-result" role="status">
            {!chosen.length
              ? "Pilih lot untuk menghitung potensi tambahan."
              : delta > 0
                ? "Masih kurang " + formatKg(delta) + " jika semua bukti terpilih diterima."
                : "Jika seluruh bukti terpilih diterima, " +
                  (delta === 0
                    ? "target tepat terpenuhi."
                    : "volume melebihi target sebesar " + formatKg(-delta) + ".")}
          </p>
          <div className="g-flex">
            <b>
              {marked.length} dari {lots.length} lot dipilih
            </b>
            <button
              className="g-link"
              onClick={() => setMarked(marked.length === lots.length ? [] : lots.map((l) => l.id))}
            >
              {marked.length === lots.length ? "Hapus pilihan" : "Pilih semua"}
            </button>
          </div>
          <div className="g-checklist">
            {lots.map((l) => (
              <label key={l.id}>
                <input
                  type="checkbox"
                  checked={marked.includes(l.id)}
                  onChange={(e) =>
                    setMarked(e.target.checked ? [...marked, l.id] : marked.filter((id) => id !== l.id))
                  }
                />
                <span>
                  {l.farmer_code}{" "}
                  <small>
                    {l.lot_code} · {l.plot_code}
                  </small>
                </span>
                <strong>{formatKg(l.weight_kg)}</strong>
              </label>
            ))}
          </div>
          <button title="Unduh daftar tinjauan (Excel .xlsx)" onClick={exportList} disabled={!chosen.length} className="g-btn g-primary">
            <Download />
            Unduh daftar tinjauan
          </button>
        </>
      )}
      <p className="g-note">
        Pratinjau internal. Tidak ada pesan yang dikirim, izin yang diberikan, atau stok yang dikunci.
      </p>
      <Link href={"/tugas?order=" + encodeURIComponent(order.id)} className="g-btn g-primary">
        Buka tugas <ArrowRight />
      </Link>
    </Sheet>
  );
}

export function FollowUp({ lots, onInspect }: { lots: LotItem[]; onInspect: (l: LotItem) => void }) {
  const [scope, setScope] = useState("open");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<"weight" | "code" | "reverseCode" | "light">("weight");
  const visible = lots
    .filter((l) => l.group === "missing" || l.group === "held")
    .filter((l) => scope === "open" || l.group === scope)
    .filter((l) =>
      [l.plot_code, l.lot_code, l.farmer_code]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => {
      const byCode = a.lot_code.localeCompare(b.lot_code);
      if (sort === "code" || sort === "reverseCode") return sort === "code" ? byCode : -byCode;
      return (sort === "light" ? 1 : -1) * (a.weight_kg - b.weight_kg) || byCode;
    });
  const count = visible.length;
  const size = 5;
  const start = page * size;
  return (
    <section className="g-panel g-follow" id="tindak-lanjut" aria-labelledby="queue-title">
      <header className="g-pad g-flex">
        <h2 id="queue-title">
          Perlu tindak lanjut <span>{count}</span>
        </h2>
        <div className="g-filter">
          <div className="g-search">
            <Search size={16} />
            <input
              aria-label="Cari lot, petani atau kebun"
              placeholder="Cari lot"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            {query && (
              <button
                aria-label="Hapus pencarian"
                onClick={() => {
                  setQuery("");
                  setPage(0);
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <label className="g-select">
            <SlidersHorizontal size={15} />
            <select
              aria-label="Filter status"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                setPage(0);
              }}
            >
              <option value="open">Semua status</option>
              <option value="missing">Kurang bukti</option>
              <option value="held">Ditahan</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </header>
      <table>
        <thead>
          <tr>
            <th
              scope="col"
              aria-sort={sort === "code" ? "ascending" : sort === "reverseCode" ? "descending" : "none"}
            >
              <button
                onClick={() => {
                  setSort(sort === "code" ? "reverseCode" : "code");
                  setPage(0);
                }}
              >
                Lot <ChevronsUpDown size={13} />
              </button>
            </th>
            <th scope="col">Petani</th>
            <th scope="col">Kebun</th>
            <th
              scope="col"
              aria-sort={sort === "weight" ? "descending" : sort === "light" ? "ascending" : "none"}
            >
              <button
                onClick={() => {
                  setSort(sort === "weight" ? "light" : "weight");
                  setPage(0);
                }}
              >
                Berat <ChevronsUpDown size={13} />
              </button>
            </th>
            <th scope="col">Status</th>
            <th aria-label="Detail lot" />
          </tr>
        </thead>
        <tbody>
          {visible.slice(start, start + size).map((lot) => (
            <tr key={lot.id}>
              <td>
                <button
                  className="g-row-action"
                  onClick={() => onInspect(lot)}
                  aria-label={"Lihat rincian lot " + lot.lot_code}
                >
                  <strong>{lot.lot_code}</strong>
                  <small>{lot.farmer_code}</small>
                </button>
              </td>
              <td>{lot.farmer_code}</td>
              <td>
                <span className="g-code">
                  <MapPin size={14} />
                  {lot.plot_code}
                </span>
              </td>
              <td>{formatKg(lot.weight_kg)}</td>
              <td>
                <span className="g-status" data-group={lot.group}>
                  <i />
                  {labels[lot.group]}
                </span>
              </td>
              <td>
                <ChevronRight size={16} aria-hidden />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!count && (
        <div className="g-empty">
          <FileSearch />
          Tidak ada lot yang cocok.
          <button
            className="g-link"
            onClick={() => {
              setQuery("");
              setScope("open");
              setPage(0);
            }}
          >
            Hapus filter
          </button>
        </div>
      )}
      {count > 0 && (
        <footer className="g-pager g-flex">
          <span aria-live="polite">
            {start + 1}–{Math.min(start + size, count)} dari {count} lot · {formatKg(total(visible))}
          </span>
          <div>
            <button
              className="g-icon"
              aria-label="Halaman sebelumnya"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              className="g-icon"
              aria-label="Halaman selanjutnya"
              disabled={start + size >= count}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </footer>
      )}
    </section>
  );
}

"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  List,
  Map as MapIcon,
  MapPin,
  PackageOpen,
  Upload,
} from "lucide-react";
import { getInventory, USE_LOCAL_MAP } from "@/lib/api";
import { formatKg } from "@/lib/format";
import { EVIDENCE_STATUS_LABEL, GEO_STATUS_META, STOCK_GROUPS, isStockGroup } from "@/lib/stock-labels";
import type { StockGroup, LotItem } from "@/lib/types";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import { downloadSheet, labels, quantity, total } from "./overview/shared";
import { Sheet, LotDetails } from "./overview/FollowUp";
import { Heading, SearchBox, Status, Loading, Unavailable, useResource } from "./workspace/Common";
import { PlotMap, useGeo } from "./workspace/PlotMap";
import ImportPreview from "./ImportPreview";

const pageSize = 6;
type Sort = "code" | "desc" | "light" | "heavy";

export default function StokClient() {
  const router = useRouter(),
    params = useSearchParams();
  const filter = params.get("group");
  const group = isStockGroup(filter) ? filter : "all";
  const { data, failed, retry } = useResource(getInventory);
  const { geo, geoError } = useGeo();
  const [custom, setCustom] = useState<{ data: GeoFeatureCollection; fileName: string }>();
  const [showImport, setImport] = useState(false);
  const [view, setView] = useState<"list" | "map">("list");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<Sort>("code");
  const [details, setDetails] = useState<LotItem>();
  const [selection, choose] = useState<{ code: string | null; token: number }>({ code: null, token: 0 });
  const mapData = custom?.data ?? geo;
  const lots = data?.items;
  const statusByPlot = useMemo(
    () => Object.fromEntries((lots ?? []).map((l) => [l.plot_code.toUpperCase(), l.geo_status])),
    [lots],
  );
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (lots ?? [])
      .filter(
        (l) =>
          (group === "all" || l.group === group) &&
          [l.lot_code, l.plot_code, l.farmer_code, l.hold_reason].join(" ").toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const byCode = a.lot_code.localeCompare(b.lot_code);
        if (sort === "code" || sort === "desc") return sort === "code" ? byCode : -byCode;
        return (sort === "light" ? 1 : -1) * (a.weight_kg - b.weight_kg) || byCode;
      });
  }, [lots, group, query, sort]);
  const visible = useMemo(
    () => (group === "all" && !query.trim() ? undefined : matches.map((l) => l.plot_code)),
    [matches, group, query],
  );
  if (failed) return <Unavailable message="Stok belum dapat dimuat" retry={retry} />;
  if (!data || !lots) return <Loading label="Memuat stok" />;
  const { summary } = data;
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const current = Math.min(page, pages - 1);
  const start = current * pageSize;
  const code = selection.code;
  const focused = custom ? [] : lots.filter((l) => l.plot_code.toUpperCase() === code);
  const hasShape = mapData?.features.some(
    (f) => f.geometry && String(f.properties?.plot_code).toUpperCase() === code,
  );
  function focus(code: string | null) {
    choose((prev) => ({ code, token: prev.token + 1 }));
    if (code) {
      const index = matches.findIndex((l) => l.plot_code.toUpperCase() === code);
      if (index >= 0) setPage(Math.floor(index / pageSize));
    }
  }
  function changeGroup(next: "all" | StockGroup) {
    setPage(0);
    focus(null);
    router.replace(next === "all" ? "/stok" : "/stok?group=" + next, { scroll: false });
  }
  function exportLots() {
    downloadSheet("SiapEUDR-stok-" + group, [
      ["Lot", "Petani", "Kebun", "Berat (kg)", "Status", "Peta", "Bukti", "Tanggal siap", "Catatan"],
      ...matches.map((l) => [
        l.lot_code,
        l.farmer_code,
        l.plot_code,
        l.weight_kg,
        labels[l.group],
        GEO_STATUS_META[l.geo_status].label,
        EVIDENCE_STATUS_LABEL[l.evidence_status],
        l.ready_on,
        l.hold_reason ?? "",
      ]),
    ]);
  }
  const codeSort = sort === "code" ? "ascending" : sort === "desc" ? "descending" : "none";
  const weightSort = sort === "light" ? "ascending" : sort === "heavy" ? "descending" : "none";
  return (
    <div className="workspace">
      <Heading
        title="Stok & kebun"
        subtitle={
          <>
            <PackageOpen size={16} />
            {lots.length} lot · {new Set(lots.map((l) => l.plot_code)).size} kebun
          </>
        }
        actions={
          <>
            <button
              className="g-btn g-download"
              aria-label="Unduh stok sesuai filter"
              title="Unduh stok sesuai filter (CSV)"
              disabled={!matches.length}
              onClick={exportLots}
            >
              <Download />
              <span>Unduh stok</span>
            </button>
            <button className="g-btn g-primary" onClick={() => setImport(true)}>
              <Upload />
              Impor data
            </button>
          </>
        }
      />
      <section className="g-panel w-stockstrip" aria-label="Filter kelompok stok">
        {(["all", ...STOCK_GROUPS] as const).map((g) => {
          const amount = g === "all" ? summary.total : summary[g];
          return (
            <button key={g} data-group={g} aria-pressed={group === g} onClick={() => changeGroup(g)}>
              <span>
                {g === "all" ? <PackageOpen size={16} /> : <i />}
                {g === "all" ? "Total stok" : labels[g]}
              </span>
              <b>
                {quantity(amount)} <small>kg</small>
              </b>
            </button>
          );
        })}
      </section>
      <div className="w-mobilemode" role="group" aria-label="Tampilan stok">
        <button aria-pressed={view === "list"} onClick={() => setView("list")}>
          <List size={17} /> Daftar lot
        </button>
        <button aria-pressed={view === "map"} onClick={() => setView("map")}>
          <MapIcon size={17} /> Peta kebun
        </button>
      </div>
      <div className="w-stockgrid" data-view={view}>
        <section className="g-panel w-stocklist">
          <header className="g-flex w-blockhead">
            <h2>
              Daftar lot <small>{matches.length}</small>
            </h2>
            <SearchBox
              value={query}
              label="Cari lot, kebun, petani"
              onChange={(q) => {
                setQuery(q);
                setPage(0);
                focus(null);
              }}
            />
          </header>
          <table className="w-table">
            <thead>
              <tr>
                <th aria-sort={codeSort}>
                  <button
                    onClick={() => {
                      setSort(sort === "code" ? "desc" : "code");
                      setPage(0);
                    }}
                  >
                    Lot <ChevronsUpDown size={13} />
                  </button>
                </th>
                <th>Kebun</th>
                <th aria-sort={weightSort}>
                  <button
                    onClick={() => {
                      setSort(sort === "heavy" ? "light" : "heavy");
                      setPage(0);
                    }}
                  >
                    Berat <ChevronsUpDown size={13} />
                  </button>
                </th>
                <th>Status</th>
                <th aria-label="Lihat rincian" />
              </tr>
            </thead>
            <tbody>
              {matches.slice(start, start + pageSize).map((l) => (
                <tr key={l.id} data-focus={l.plot_code.toUpperCase() === code}>
                  <td>
                    <button
                      className="w-selectlot"
                      aria-label={"Fokus ke kebun " + l.plot_code + " dari lot " + l.lot_code}
                      onClick={() => {
                        focus(l.plot_code.toUpperCase());
                        setView("map");
                        if (window.matchMedia("(max-width:980px)").matches)
                          requestAnimationFrame(() =>
                            document.querySelector(".w-mobilemode")?.scrollIntoView({ block: "start" }),
                          );
                      }}
                    >
                      <strong>{l.lot_code}</strong>
                      <small>{l.farmer_code}</small>
                    </button>
                  </td>
                  <td>
                    <Link href={"/kebun/" + encodeURIComponent(l.plot_code)} title="Buka detail kebun">
                      <MapPin size={14} />
                      {l.plot_code}
                    </Link>
                  </td>
                  <td>{formatKg(l.weight_kg)}</td>
                  <td>
                    <Status group={l.group} />
                  </td>
                  <td>
                    <button
                      className="g-icon"
                      aria-label={"Rincian lot " + l.lot_code}
                      onClick={() => setDetails(l)}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!matches.length && (
            <div className="g-empty">
              <p>Tidak ada lot yang cocok.</p>
              <button
                className="g-btn"
                onClick={() => {
                  setQuery("");
                  changeGroup("all");
                }}
              >
                Hapus filter
              </button>
            </div>
          )}
          <footer className="g-flex g-pager">
            <span aria-live="polite">
              {matches.length ? start + 1 : 0}–{Math.min(start + pageSize, matches.length)} dari{" "}
              {matches.length} lot · {formatKg(total(matches))}
            </span>
            <div>
              <button
                disabled={!current}
                className="g-icon"
                aria-label="Halaman sebelumnya"
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                disabled={current >= pages - 1}
                className="g-icon"
                aria-label="Halaman berikutnya"
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </footer>
        </section>
        <section className="g-panel w-mapbox">
          <header className="g-flex w-blockhead">
            <h2>Peta kebun</h2>
            {custom ? (
              <button
                className="g-link"
                onClick={() => {
                  setCustom(undefined);
                  focus(null);
                }}
              >
                Tutup impor
              </button>
            ) : (
              <span className="w-caption">
                <MapPin size={15} />
                {USE_LOCAL_MAP && !custom ? "Aceh Tengah" : "Kebun"}
              </span>
            )}
          </header>
          {custom && <p className="w-annotation">{custom.fileName} · Pratinjau lokal tanpa pencocokan stok</p>}
          <PlotMap
            data={mapData}
            error={geoError}
            simulated={!custom && USE_LOCAL_MAP}
            statusByPlot={custom ? {} : statusByPlot}
            visiblePlotCodes={custom ? undefined : visible}
            selectedPlot={code}
            focusToken={selection.token}
            onSelectPlot={custom ? (plot) => choose((prev) => ({ code: plot, token: prev.token + 1 })) : focus}
          />
          <div className="w-mapfoot">
            {code ? (
              <>
                <div>
                  <b>Kebun {code}</b>
                  <p>
                    {!hasShape
                      ? "Poligon tidak ditemukan pada peta ini."
                      : focused.length
                        ? focused.length +
                          " lot · " +
                          formatKg(total(focused)) +
                          " · " +
                          GEO_STATUS_META[focused[0].geo_status].label
                        : "Belum terhubung ke lot koperasi."}
                  </p>
                </div>
                {focused.length > 0 && (
                  <Link href={"/kebun/" + encodeURIComponent(code)} className="g-link">
                    Detail kebun <ArrowRight size={16} />
                  </Link>
                )}
              </>
            ) : (
              <p>
                {custom ? "Pratinjau berkas lokal. " : USE_LOCAL_MAP ? "Batas kebun simulasi. " : ""}Pilih
                lot atau area di peta untuk melihat rincian kebun.
              </p>
            )}
          </div>
        </section>
      </div>
      {details && <LotDetails lot={details} close={() => setDetails(undefined)} />}
      {showImport && (
        <Sheet title="Impor data" close={() => setImport(false)}>
          <ImportPreview
            activeCustomFileName={custom?.fileName ?? null}
            onApplyGeoJson={(data, fileName) => {
              setCustom({ data, fileName });
              setImport(false);
              setQuery("");
              changeGroup("all");
              setView("map");
            }}
            onResetGeoJson={() => {
              setCustom(undefined);
              focus(null);
              setImport(false);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

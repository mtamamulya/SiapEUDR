"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import ImportPreview from "@/components/ImportPreview";
import { getLots, getStockSummary, IS_DEMO_MODE } from "@/lib/api";
import { formatDateId, formatKg } from "@/lib/format";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import {
  EVIDENCE_STATUS_DOT,
  EVIDENCE_STATUS_LABEL,
  GEO_STATUS_META,
  isStockGroup,
  STOCK_GROUP_META,
  STOCK_GROUPS,
} from "@/lib/stock-labels";
import type { GeoCheckStatus, LotItem, StockGroup, StockSummary } from "@/lib/types";

const KebunMap = dynamic(() => import("@/components/KebunMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[360px] w-full animate-pulse rounded-xl bg-[#F1F3F6]" />
  ),
});

type FilterGroup = "all" | StockGroup;

export default function StokClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawGroup = searchParams.get("group");
  const activeGroup: FilterGroup = isStockGroup(rawGroup) ? rawGroup : "all";

  const [lots, setLots] = useState<LotItem[]>([]);
  const [summary, setSummary] = useState<StockSummary | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // State peta Leaflet & pratinjau impor
  const [defaultGeo, setDefaultGeo] = useState<GeoFeatureCollection | null>(null);
  const [customGeo, setCustomGeo] = useState<{
    data: GeoFeatureCollection;
    fileName: string;
  } | null>(null);
  const [geoLoading, setGeoLoading] = useState(true);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<string | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [lotList, stockSummary] = await Promise.all([
          getLots(),
          getStockSummary(),
        ]);
        if (!cancelled) {
          setLots(lotList);
          setSummary(stockSummary);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar stok dan kebun."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [retryKey]);

  useEffect(() => {
    let cancelled = false;

    async function loadGeo() {
      setGeoLoading(true);
      setGeoError(null);
      try {
        const res = await fetch("/data/kebun-demo.geojson", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(
            `File /data/kebun-demo.geojson belum ditemukan (HTTP ${res.status}).`
          );
        }
        const json = (await res.json()) as GeoFeatureCollection;
        if (!cancelled) {
          setDefaultGeo(json);
        }
      } catch (err) {
        if (!cancelled) {
          setGeoError(
            err instanceof Error
              ? err.message
              : "Peta GeoJSON belum bisa dimuat."
          );
        }
      } finally {
        if (!cancelled) setGeoLoading(false);
      }
    }

    void loadGeo();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeGeo = customGeo?.data ?? defaultGeo;

  const statusByPlot = useMemo(() => {
    const map: Record<string, GeoCheckStatus> = {};
    for (const lot of lots) {
      map[lot.plot_code.toUpperCase()] = lot.geo_status;
    }
    return map;
  }, [lots]);

  const filteredLots = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lots.filter((lot) => {
      if (activeGroup !== "all" && lot.group !== activeGroup) return false;
      if (!q) return true;
      return (
        lot.lot_code.toLowerCase().includes(q) ||
        lot.plot_code.toLowerCase().includes(q) ||
        lot.farmer_code.toLowerCase().includes(q) ||
        (lot.hold_reason ?? "").toLowerCase().includes(q)
      );
    });
  }, [lots, activeGroup, query]);

  const visiblePlotCodes = useMemo(
    () =>
      activeGroup === "all" && !query.trim()
        ? undefined
        : filteredLots.map((lot) => lot.plot_code),
    [activeGroup, query, filteredLots]
  );

  const filteredTotalKg = useMemo(
    () => filteredLots.reduce((acc, item) => acc + item.weight_kg, 0),
    [filteredLots]
  );

  function selectGroup(group: FilterGroup) {
    const targetUrl = group === "all" ? "/stok" : `/stok?group=${group}`;
    router.replace(targetUrl, { scroll: false });
  }

  function focusPlotOnMap(plotCode: string) {
    setSelectedPlot(plotCode.toUpperCase());
    setFocusToken((n) => n + 1);
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-live="polite">
        <div className="h-9 w-56 animate-pulse rounded-xl bg-slate-200/80" />
        <div className="h-12 w-full animate-pulse rounded-2xl bg-white shadow-card" />
        <div className="h-72 w-full animate-pulse rounded-2xl bg-white shadow-card" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <section
        role="alert"
        className="rounded-2xl bg-[#FCEEEE] p-6 text-[#9E352A] shadow-card"
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[#B91C1C]"
          />
          Gagal memuat data
        </div>
        <h1 className="mt-2 text-lg font-bold text-[#0F172A]">
          Data stok dan kebun belum bisa dimuat
        </h1>
        <p className="mt-1 text-sm text-[#9E352A]">
          {error ?? "Ringkasan stok tidak tersedia."}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((k) => k + 1)}
          className="mt-4 rounded-xl bg-[#B91C1C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] focus-visible:ring-offset-2"
        >
          Coba lagi
        </button>
      </section>
    );
  }

  const selectedLots = selectedPlot
    ? lots.filter((l) => l.plot_code.toUpperCase() === selectedPlot)
    : [];

  return (
    <div className="space-y-5">
      {/* Header transparan langsung di atas kanvas #F5F6F8 */}
      <header className="flex flex-wrap items-end justify-between gap-4 bg-transparent">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
            Stok dan kebun
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Total stok terdaftar{" "}
            <strong className="font-semibold text-[#0F172A] tabular-nums">
              {formatKg(summary.total)}
            </strong>{" "}
            · klik poligon atau tombol fokus untuk sinkronisasi dua arah
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowImport((prev) => !prev)}
          aria-expanded={showImport}
          className={`min-h-10 rounded-xl px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] ${
            showImport
              ? "bg-[#1F4A3A] text-white hover:bg-[#17392C]"
              : "bg-white text-[#1F4A3A] shadow-card hover:bg-[#EEF4F1]"
          }`}
        >
          {showImport
            ? "Tutup pratinjau impor"
            : "Impor pratinjau CSV / GeoJSON"}
        </button>
      </header>

      {IS_DEMO_MODE && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-[#FDF5E8] px-4 py-3 text-xs text-[#9A5B13]">
          <span
            aria-hidden="true"
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#C67D24]"
          />
          <p>
            <strong>Data simulasi lokal:</strong> menampilkan{" "}
            <span className="tabular-nums">{lots.length}</span> baris lot sampel
            (total{" "}
            <span className="tabular-nums">{formatKg(summary.total)}</span>) dan
            poligon sintetis Gayo (bukan batas kebun nyata) sebelum integrasi
            API B02 &amp; hasil B01.
          </p>
        </div>
      )}

      {showImport && (
        <ImportPreview
          activeCustomFileName={customGeo?.fileName ?? null}
          onApplyGeoJson={(collection, fileName) => {
            setCustomGeo({ data: collection, fileName });
            setSelectedPlot(null);
            setFocusToken((n) => n + 1);
          }}
          onResetGeoJson={() => {
            setCustomGeo(null);
            setSelectedPlot(null);
            setFocusToken((n) => n + 1);
          }}
        />
      )}

      {/* Filter kelompok stok (segmented chips tanpa outline keras) */}
      <section
        aria-label="Filter kelompok stok"
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          onClick={() => selectGroup("all")}
          aria-pressed={activeGroup === "all"}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] ${
            activeGroup === "all"
              ? "bg-[#1F4A3A] text-white"
              : "bg-white text-[#475569] shadow-card hover:text-[#0F172A]"
          }`}
        >
          Semua · {formatKg(summary.total)}
        </button>

        {STOCK_GROUPS.map((group) => {
          const meta = STOCK_GROUP_META[group];
          const active = activeGroup === group;
          return (
            <button
              key={group}
              type="button"
              onClick={() => selectGroup(group)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] ${
                active
                  ? "bg-[#1F4A3A] text-white"
                  : "bg-white text-[#475569] shadow-card hover:text-[#0F172A]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  active ? "bg-white" : meta.dotClass
                }`}
              />
              {meta.shortLabel} · {formatKg(summary[group])}
            </button>
          );
        })}
      </section>

      {/* Panel peta Leaflet dua arah */}
      <section className="space-y-3 rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0F172A]">
            Peta kebun{" "}
            {customGeo ? (
              <span className="text-xs font-semibold text-[#1F4A3A]">
                · pratinjau: {customGeo.fileName}
              </span>
            ) : (
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                ·{" "}
                {activeGeo
                  ? `${activeGeo.features.length} poligon simulasi`
                  : "simulasi Gayo"}
              </span>
            )}
          </h2>

          {selectedPlot && (
            <button
              type="button"
              onClick={() => setSelectedPlot(null)}
              className="rounded-lg bg-[#F5F6F8] px-2.5 py-1 text-xs font-semibold text-[#475569] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Bersihkan pilihan ({selectedPlot})
            </button>
          )}
        </div>

        {geoLoading && !activeGeo ? (
          <div className="h-[360px] w-full animate-pulse rounded-xl bg-[#F1F3F6]" />
        ) : activeGeo ? (
          <KebunMap
            data={activeGeo}
            statusByPlot={statusByPlot}
            visiblePlotCodes={visiblePlotCodes}
            selectedPlot={selectedPlot}
            focusToken={focusToken}
            onSelectPlot={(code) => setSelectedPlot(code)}
          />
        ) : (
          <div className="rounded-xl bg-[#F8F9FB] p-4 text-xs text-[#475569]">
            <p className="font-semibold text-[#0F172A]">
              Peta poligon belum tersedia.
            </p>
            <p className="mt-1">
              {geoError ?? "Salin kebun-demo.geojson ke web/public/data/."}{" "}
              Tabel stok di bawah tetap aktif dan dapat dibaca penuh.
            </p>
          </div>
        )}

        {selectedPlot && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#EEF4F1] px-4 py-3 text-xs text-[#1F4A3A]">
            <div>
              <strong>Kebun terpilih: {selectedPlot}</strong> ·{" "}
              {selectedLots.length > 0 ? (
                <span className="tabular-nums">
                  {selectedLots.length} lot terkait (
                  {formatKg(
                    selectedLots.reduce((sum, l) => sum + l.weight_kg, 0)
                  )}
                  )
                </span>
              ) : (
                "Belum termasuk dalam 12 lot sampel lokal."
              )}
            </div>
            <Link
              href={`/kebun/${selectedPlot}`}
              className="rounded-xl bg-[#1F4A3A] px-3.5 py-1.5 font-semibold text-white transition hover:bg-[#17392C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Detail kebun {selectedPlot} →
            </Link>
          </div>
        )}
      </section>

      {/* Kolom pencarian */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-card sm:px-5">
        <div className="w-full sm:max-w-sm">
          <label htmlFor="cari-stok" className="sr-only">
            Cari lot, kebun, petani, atau alasan tahan
          </label>
          <input
            id="cari-stok"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari lot (L085), kebun (P095), atau alasan tahan..."
            className="w-full rounded-xl border border-slate-200 bg-[#F8F9FB] px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          />
        </div>

        <p className="text-xs text-[#64748B] tabular-nums" aria-live="polite">
          Menampilkan <strong className="text-[#0F172A]">{filteredLots.length}</strong>{" "}
          lot · <strong className="text-[#0F172A]">{formatKg(filteredTotalKg)}</strong>
        </p>
      </section>

      {/* Hasil kosong */}
      {filteredLots.length === 0 ? (
        <section className="rounded-2xl bg-white p-8 text-center shadow-card">
          <p className="text-sm font-medium text-[#475569]">
            Tidak ada lot yang cocok dengan filter atau kata kunci ini.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              selectGroup("all");
            }}
            className="mt-4 rounded-xl bg-[#F5F6F8] px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-[#E9ECEF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Reset filter
          </button>
        </section>
      ) : (
        <>
          {/* Tampilan kartu untuk ponsel (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredLots.map((lot) => {
              const groupMeta = STOCK_GROUP_META[lot.group];
              const geoMeta = GEO_STATUS_META[lot.geo_status];
              const isSelected = selectedPlot === lot.plot_code.toUpperCase();
              return (
                <article
                  key={lot.id}
                  className={`space-y-3 rounded-2xl p-4 shadow-card transition ${
                    isSelected ? "bg-[#EEF4F1]" : "bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-bold text-[#0F172A]">
                        {lot.lot_code} ·{" "}
                        <Link
                          href={`/kebun/${lot.plot_code}`}
                          className="text-[#1F4A3A] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
                        >
                          {lot.plot_code}
                        </Link>
                      </p>
                      <p className="text-xs text-[#64748B] tabular-nums">
                        Petani {lot.farmer_code} · Siap{" "}
                        {formatDateId(lot.ready_on)}
                      </p>
                    </div>
                    <p className="text-base font-bold text-[#0F172A] tabular-nums">
                      {formatKg(lot.weight_kg)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${groupMeta.badgeClass}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${groupMeta.dotClass}`}
                      />
                      {groupMeta.tag}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${geoMeta.badgeClass}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${geoMeta.dotClass}`}
                      />
                      {lot.geo_status}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F3F6] px-2.5 py-0.5 text-[11px] font-medium text-[#334155]">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${EVIDENCE_STATUS_DOT[lot.evidence_status]}`}
                      />
                      Bukti: {EVIDENCE_STATUS_LABEL[lot.evidence_status]}
                    </span>
                  </div>

                  {lot.hold_reason && (
                    <p className="rounded-xl bg-[#F8F9FB] p-3 text-xs text-[#475569]">
                      {lot.hold_reason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => focusPlotOnMap(lot.plot_code)}
                      className="rounded-xl bg-[#F5F6F8] px-3 py-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
                    >
                      Fokus peta
                    </button>
                    <Link
                      href={`/kebun/${lot.plot_code}`}
                      className="inline-flex rounded-xl bg-[#EEF4F1] px-3 py-1.5 text-xs font-semibold text-[#1F4A3A] hover:bg-[#e1ede7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
                    >
                      Detail kebun {lot.plot_code} →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Tampilan tabel untuk tablet & desktop (md ke atas) */}
          <div className="hidden overflow-hidden rounded-2xl bg-white shadow-card md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-[#F8F9FB] text-xs font-semibold text-[#64748B]">
                  <tr>
                    <th className="px-5 py-3.5">Lot</th>
                    <th className="px-4 py-3.5">Kebun</th>
                    <th className="px-4 py-3.5">Petani</th>
                    <th className="px-4 py-3.5 text-right">Berat</th>
                    <th className="px-4 py-3.5">Kelompok</th>
                    <th className="px-4 py-3.5">Sinyal peta</th>
                    <th className="px-4 py-3.5">Bukti</th>
                    <th className="px-4 py-3.5">Tanggal siap</th>
                    <th className="px-4 py-3.5">Catatan / alasan tahan</th>
                    <th className="px-5 py-3.5 text-right">Peta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F3]">
                  {filteredLots.map((lot) => {
                    const groupMeta = STOCK_GROUP_META[lot.group];
                    const geoMeta = GEO_STATUS_META[lot.geo_status];
                    const isSelected =
                      selectedPlot === lot.plot_code.toUpperCase();
                    return (
                      <tr
                        key={lot.id}
                        className={`align-top transition ${
                          isSelected ? "bg-[#EEF4F1]" : "hover:bg-[#F8F9FB]/70"
                        }`}
                      >
                        <td className="px-5 py-3.5 font-semibold text-[#0F172A] whitespace-nowrap">
                          {lot.lot_code}
                          {isSelected && (
                            <span className="ml-1.5 inline-block rounded-full bg-[#1F4A3A] px-2 py-0.5 text-[10px] font-semibold text-white">
                              Terpilih
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Link
                            href={`/kebun/${lot.plot_code}`}
                            className="font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
                          >
                            {lot.plot_code}
                          </Link>
                        </td>
                        <td className="px-4 py-3.5 text-[#475569] whitespace-nowrap">
                          {lot.farmer_code}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold text-[#0F172A] whitespace-nowrap tabular-nums">
                          {formatKg(lot.weight_kg)}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${groupMeta.badgeClass}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${groupMeta.dotClass}`}
                            />
                            {groupMeta.tag}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${geoMeta.badgeClass}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${geoMeta.dotClass}`}
                            />
                            {lot.geo_status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#475569] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${EVIDENCE_STATUS_DOT[lot.evidence_status]}`}
                            />
                            {EVIDENCE_STATUS_LABEL[lot.evidence_status]}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#475569] whitespace-nowrap tabular-nums">
                          {formatDateId(lot.ready_on)}
                        </td>
                        <td className="max-w-xs px-4 py-3.5 text-xs text-[#475569]">
                          {lot.hold_reason ?? "—"}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => focusPlotOnMap(lot.plot_code)}
                            className="rounded-lg bg-[#F5F6F8] px-2.5 py-1 text-xs font-semibold text-[#475569] transition hover:bg-[#EEF4F1] hover:text-[#1F4A3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
                          >
                            Fokus
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

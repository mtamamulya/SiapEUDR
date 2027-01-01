"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { getLots, getPlotCheck } from "@/lib/api";
import { formatDateId, formatKg } from "@/lib/format";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import {
  EVIDENCE_STATUS_DOT,
  EVIDENCE_STATUS_LABEL,
  GEO_STATUS_META,
  STOCK_GROUP_META,
} from "@/lib/stock-labels";
import type { LotItem, PlotCheck } from "@/lib/types";

const KebunMap = dynamic(() => import("@/components/KebunMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[260px] w-full animate-pulse rounded-xl bg-[#F1F3F6]" />
  ),
});

const idDecimal = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

function formatHa(value: number | null): string {
  return value === null ? "Belum tersedia" : `${idDecimal.format(value)} ha`;
}

function formatPct(value: number | null): string {
  return value === null ? "Belum tersedia" : `${idDecimal.format(value)}%`;
}

function DetailKebunSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <div className="h-9 w-48 animate-pulse rounded-xl bg-slate-200/80" />
      <div className="h-24 w-full animate-pulse rounded-2xl bg-white shadow-card" />
      <div className="h-64 w-full animate-pulse rounded-2xl bg-white shadow-card" />
    </div>
  );
}

function DetailKebunContent() {
  const params = useParams<{ id: string }>();
  const rawId = typeof params?.id === "string" ? params.id : "";
  const plotCode = decodeURIComponent(rawId).toUpperCase();

  const [check, setCheck] = useState<PlotCheck | null>(null);
  const [relatedLots, setRelatedLots] = useState<LotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [geoData, setGeoData] = useState<GeoFeatureCollection | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/kebun-demo.geojson", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) {
          throw new Error(`File GeoJSON gagal dimuat (HTTP ${r.status}).`);
        }
        return r.json();
      })
      .then((json: GeoFeatureCollection | null) => {
        if (!cancelled && json) setGeoData(json);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setGeoError(
            err instanceof Error
              ? err.message
              : "File GeoJSON gagal dibaca untuk pratinjau."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!plotCode) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [plotCheck, allLots] = await Promise.all([
          getPlotCheck(plotCode),
          getLots(),
        ]);
        if (!cancelled) {
          setCheck(plotCheck);
          setRelatedLots(
            allLots.filter((lot) => lot.plot_code.toUpperCase() === plotCode)
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Gagal memuat detail pemeriksaan kebun."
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
  }, [plotCode, retryKey]);

  if (loading) {
    return <DetailKebunSkeleton />;
  }

  if (error || !check) {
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
          Detail kebun {plotCode} belum bisa dimuat
        </h1>
        <p className="mt-1 text-sm text-[#9E352A]">
          {error ?? "Data pemeriksaan kebun tidak ditemukan."}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setRetryKey((k) => k + 1)}
            className="rounded-xl bg-[#B91C1C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#991B1B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Coba lagi
          </button>
          <Link
            href="/stok"
            className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] shadow-card hover:bg-[#F5F6F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Kembali ke Stok dan kebun
          </Link>
        </div>
      </section>
    );
  }

  const geoMeta = GEO_STATUS_META[check.status];

  return (
    <div className="space-y-6">
      {/* Header transparan */}
      <header className="space-y-2 bg-transparent">
        <Link
          href="/stok"
          className="inline-flex items-center text-xs font-semibold text-[#1F4A3A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A] rounded"
        >
          ← Kembali ke Stok dan kebun
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
              Detail kebun {check.plot_code}
            </h1>
            <p className="mt-1 text-sm text-[#64748B] tabular-nums">
              Sumber: {check.source ?? "Belum tersedia"} · Tahun:{" "}
              {check.year ?? "Belum tersedia"}
              {check.synthetic ? " · Data sintetis" : ""}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${geoMeta.badgeClass}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${geoMeta.dotClass}`}
            />
            {geoMeta.label}
          </span>
        </div>
      </header>

      {/* Alasan tahan atau catatan status */}
      {check.hold_reason ? (
        <section
          className={`flex items-start gap-3 rounded-2xl p-4 text-sm sm:p-5 ${
            check.status === "REVIEW"
              ? "bg-[#FDF5E8] text-[#9A5B13]"
              : "bg-[#F1F3F6] text-[#334155]"
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
              check.status === "REVIEW" ? "bg-[#C67D24]" : "bg-[#64748B]"
            }`}
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide">
              Alasan tahan / perlu tinjauan
            </p>
            <p className="mt-1 text-[#0F172A]">{check.hold_reason}</p>
          </div>
        </section>
      ) : (
        <section className="flex items-start gap-3 rounded-2xl bg-[#ECF7F1] p-4 text-sm text-[#166534] sm:p-5">
          <span
            aria-hidden="true"
            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#1F4A3A]"
          />
          <p>
            Tidak ada alasan tahan aktif pada pemeriksaan saat ini. Peta hanya
            alat bantu penyaringan awal, bukan jaminan kepatuhan EUDR secara
            hukum.
          </p>
        </section>
      )}

      {/* Ringkasan pemeriksaan spasial: grid datar tanpa card-inside-card */}
      <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <h2 className="text-base font-bold text-[#0F172A]">
            Ringkasan pemeriksaan kebun
          </h2>
          <span className="text-xs text-[#64748B]">
            Tabel tetap terbaca tanpa bergantung pada peta
          </span>
        </div>

        <dl className="grid grid-cols-1 gap-x-8 divide-y divide-[#EEF0F3] border-t border-[#EEF0F3] sm:grid-cols-2 lg:grid-cols-3 lg:divide-y-0">
          <div className="py-4 lg:border-b lg:border-[#EEF0F3]">
            <dt className="text-xs font-medium text-[#64748B]">Luas surat</dt>
            <dd className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
              {formatHa(check.deed_ha)}
            </dd>
          </div>
          <div className="py-4 lg:border-b lg:border-[#EEF0F3]">
            <dt className="text-xs font-medium text-[#64748B]">Luas poligon</dt>
            <dd className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
              {formatHa(check.polygon_ha)}
            </dd>
          </div>
          <div className="py-4 lg:border-b lg:border-[#EEF0F3]">
            <dt className="text-xs font-medium text-[#64748B]">Cakupan peta</dt>
            <dd className="mt-1 text-lg font-bold text-[#0F172A] tabular-nums">
              {formatPct(check.coverage_pct)}
            </dd>
          </div>
          <div className="py-4">
            <dt className="text-xs font-medium text-[#64748B]">
              Sinyal tutupan 2020
            </dt>
            <dd className="mt-1 text-base font-semibold text-[#0F172A] tabular-nums">
              {formatHa(check.cover_2020_ha)}
            </dd>
          </div>
          <div className="py-4">
            <dt className="text-xs font-medium text-[#64748B]">
              Kehilangan setelah 2020
            </dt>
            <dd className="mt-1 text-base font-semibold text-[#0F172A] tabular-nums">
              {formatHa(check.loss_after_2020_ha)}
            </dd>
          </div>
          <div className="py-4">
            <dt className="text-xs font-medium text-[#64748B]">
              Tumpang tindih (overlap)
            </dt>
            <dd className="mt-1 text-base font-semibold text-[#0F172A] tabular-nums">
              {formatHa(check.overlap_ha)}
            </dd>
          </div>
        </dl>

        <div className="mt-5">
          {geoData ? (
            <KebunMap
              data={geoData}
              statusByPlot={{ [check.plot_code.toUpperCase()]: check.status }}
              selectedPlot={check.plot_code}
              focusToken={1}
              heightClassName="h-[260px]"
            />
          ) : (
            <div className="rounded-xl bg-[#F8F9FB] p-4 text-xs text-[#475569]">
              Pratinjau poligon untuk kebun{" "}
              <strong className="text-[#0F172A]">{check.plot_code}</strong>{" "}
              belum tersedia. {geoError ?? "File GeoJSON belum tersedia."} Angka
              pemeriksaan pada tabel di atas tetap menjadi acuan baca.
            </div>
          )}
        </div>
      </section>

      {/* Lot yang terkait dengan kebun ini */}
      <section className="overflow-hidden rounded-2xl bg-white shadow-card">
        <div className="px-5 pt-5 pb-4 sm:px-6">
          <h2 className="text-base font-bold text-[#0F172A] tabular-nums">
            Lot terkait ({relatedLots.length})
          </h2>
        </div>

        {relatedLots.length === 0 ? (
          <p className="border-t border-[#EEF0F3] px-5 py-6 text-sm text-[#64748B] sm:px-6">
            Tidak ada lot sampel lokal yang terhubung langsung ke kebun{" "}
            {check.plot_code}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-[#F8F9FB] text-xs font-semibold text-[#64748B]">
                <tr>
                  <th className="px-6 py-3">Kode lot</th>
                  <th className="px-4 py-3">Petani</th>
                  <th className="px-4 py-3 text-right">Berat</th>
                  <th className="px-4 py-3">Kelompok</th>
                  <th className="px-4 py-3">Bukti</th>
                  <th className="px-6 py-3">Tanggal siap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {relatedLots.map((lot) => {
                  const groupMeta = STOCK_GROUP_META[lot.group];
                  return (
                    <tr key={lot.id} className="hover:bg-[#F8F9FB]/70">
                      <td className="px-6 py-3.5 font-semibold text-[#0F172A] whitespace-nowrap">
                        {lot.lot_code}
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
                      <td className="px-4 py-3.5 text-xs text-[#475569] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${EVIDENCE_STATUS_DOT[lot.evidence_status]}`}
                          />
                          {EVIDENCE_STATUS_LABEL[lot.evidence_status]}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-[#475569] whitespace-nowrap tabular-nums">
                        {formatDateId(lot.ready_on)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function DetailKebunPage() {
  return (
    <Suspense fallback={<DetailKebunSkeleton />}>
      <DetailKebunContent />
    </Suspense>
  );
}

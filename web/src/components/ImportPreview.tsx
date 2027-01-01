"use client";

import { useState, type ChangeEvent } from "react";
import {
  parseCsvPreview,
  validateGeoJsonText,
  type CsvPreviewSummary,
  type GeoFeatureCollection,
  type GeoPreviewSummary,
} from "@/lib/geo-preview";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

interface ImportPreviewProps {
  onApplyGeoJson: (collection: GeoFeatureCollection, fileName: string) => void;
  onResetGeoJson: () => void;
  activeCustomFileName: string | null;
}

export default function ImportPreview({
  onApplyGeoJson,
  onResetGeoJson,
  activeCustomFileName,
}: ImportPreviewProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [geoPreview, setGeoPreview] = useState<GeoPreviewSummary | null>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewSummary | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError(null);
    setGeoPreview(null);
    setCsvPreview(null);

    if (!file) {
      setFileName(null);
      return;
    }

    setFileName(file.name);

    if (file.size > MAX_FILE_BYTES) {
      setError("Ukuran file melebihi batas pratinjau lokal (5 MB).");
      return;
    }

    const lowerName = file.name.toLowerCase();
    try {
      const text = await file.text();
      if (lowerName.endsWith(".geojson") || lowerName.endsWith(".json")) {
        setGeoPreview(validateGeoJsonText(text));
      } else if (lowerName.endsWith(".csv")) {
        setCsvPreview(parseCsvPreview(text));
      } else {
        setError("Format belum didukung. Pilih file .geojson, .json, atau .csv.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "File gagal dibaca untuk pratinjau."
      );
    }
  }

  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">
            Impor pratinjau CSV / GeoJSON
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Hanya pratinjau &amp; cek struktur kolom lokal. Belum dikirim ke
            server atau dihitung spasial (validasi penuh berjalan di B01/B02).
          </p>
        </div>

        {activeCustomFileName && (
          <button
            type="button"
            onClick={onResetGeoJson}
            className="rounded-xl bg-[#F5F6F8] px-3 py-1.5 text-xs font-semibold text-[#475569] transition hover:bg-[#E9ECEF] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
          >
            Kembali ke kebun-demo.geojson
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center rounded-xl bg-[#EEF4F1] px-4 py-2 text-xs font-semibold text-[#1F4A3A] transition hover:bg-[#e1ede7] focus-within:ring-2 focus-within:ring-[#1F4A3A]">
          Pilih file (.geojson / .csv)
          <input
            type="file"
            accept=".geojson,.json,.csv,application/geo+json,application/json,text/csv"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>
        {fileName && (
          <span className="text-xs text-[#475569]">
            File dipilih: <strong className="text-[#0F172A]">{fileName}</strong>
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#FCEEEE] p-3.5 text-xs font-medium text-[#9E352A]"
        >
          {error}
        </div>
      )}

      {geoPreview && (
        <div className="space-y-3 rounded-xl bg-[#F8F9FB] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F172A] tabular-nums">
              Pratinjau GeoJSON: {geoPreview.totalFeatures} fitur ·{" "}
              {geoPreview.validGeometryCount} geometri valid
            </p>
            <button
              type="button"
              disabled={geoPreview.validGeometryCount === 0}
              onClick={() =>
                onApplyGeoJson(geoPreview.collection, fileName ?? "upload.geojson")
              }
              className="rounded-xl bg-[#1F4A3A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#17392C] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
            >
              Tampilkan sementara di peta
            </button>
          </div>

          {geoPreview.warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-[#FDF5E8] p-3 text-xs text-[#9A5B13]">
              {geoPreview.warnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}

          <div className="overflow-x-auto rounded-xl bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#F8F9FB] font-semibold text-[#64748B]">
                <tr>
                  <th className="px-3 py-2.5">plot_code</th>
                  <th className="px-3 py-2.5">deed_ha</th>
                  <th className="px-3 py-2.5">Geometri</th>
                  <th className="px-3 py-2.5">Sintetis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {geoPreview.sampleRows.map((row, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-semibold text-[#0F172A]">
                      {row.plotCode}
                    </td>
                    <td className="px-3 py-2 text-[#475569] tabular-nums">
                      {row.deedHa}
                    </td>
                    <td className="px-3 py-2 text-[#475569]">
                      {row.geometryType}
                    </td>
                    <td className="px-3 py-2 text-[#475569]">
                      {row.synthetic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {geoPreview.totalFeatures > 8 && (
            <p className="text-[11px] text-[#64748B] tabular-nums">
              Menampilkan 8 dari {geoPreview.totalFeatures} fitur pertama.
            </p>
          )}
        </div>
      )}

      {csvPreview && (
        <div className="space-y-3 rounded-xl bg-[#F8F9FB] p-4">
          <p className="text-xs font-semibold text-[#0F172A] tabular-nums">
            Pratinjau CSV: {csvPreview.totalRows} baris data ·{" "}
            {csvPreview.headers.length} kolom
          </p>

          {csvPreview.warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-[#FDF5E8] p-3 text-xs text-[#9A5B13]">
              {csvPreview.warnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}

          <div className="overflow-x-auto rounded-xl bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-[#F8F9FB] font-semibold text-[#64748B]">
                <tr>
                  {csvPreview.headers.map((header, idx) => (
                    <th key={idx} className="px-3 py-2.5 whitespace-nowrap">
                      {header || `(kolom ${idx + 1})`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {csvPreview.sampleRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3 py-2 text-[#475569] whitespace-nowrap tabular-nums"
                      >
                        {cell || "Belum tersedia"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {csvPreview.totalRows > 8 && (
            <p className="text-[11px] text-[#64748B] tabular-nums">
              Menampilkan 8 dari {csvPreview.totalRows} baris pertama.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

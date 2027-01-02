"use client";
import { TEAM_DEMO } from "@/lib/api/team";
import { TeamImport } from "./TeamSession";
import { Upload } from "@/components/ikon";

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
      setError(err instanceof Error ? err.message : "File gagal dibaca untuk pratinjau.");
    }
  }

  return (
    <div className="w-import">
      {TEAM_DEMO && <TeamImport />}
      <h3>Pratinjau lokal</h3>
      <p>
        Baca CSV untuk memeriksa kolom stok atau GeoJSON untuk melihat batas kebun di peta. Berkas tetap
        di perangkat ini.
      </p>
      <label className="w-upload">
        <Upload size={23} />
        <strong>Pilih berkas</strong>
        <span>CSV, GeoJSON atau JSON · maks. 5 MB</span>
        <input
          className="sr-only"
          type="file"
          accept=".geojson,.json,.csv,application/geo+json,application/json,text/csv"
          onChange={handleFileChange}
        />
      </label>
      {fileName && <b>{fileName}</b>}
      {error && (
        <p role="alert" className="w-alert">
          {error}
        </p>
      )}
      {activeCustomFileName && (
        <button className="g-link" onClick={onResetGeoJson}>
          Tutup peta {activeCustomFileName}
        </button>
      )}
      {(geoPreview || csvPreview) && (
        <>
          <p>
            {geoPreview
              ? geoPreview.validGeometryCount +
                " dari " +
                geoPreview.totalFeatures +
                " bentuk dapat dipetakan."
              : csvPreview?.totalRows + " baris · " + csvPreview?.headers.length + " kolom"}
          </p>
          {(geoPreview ?? csvPreview)?.warnings.map((w) => (
            <p key={w} className="w-alert">
              {w}
            </p>
          ))}
          <div className="w-preview" tabIndex={0} role="region" aria-label="Contoh isi berkas">
            <table>
              <thead>
                <tr>
                  {(csvPreview?.headers ?? ["Kebun", "Luas", "Geometri", "Simulasi"]).map((v, i) => (
                    <th key={i}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  csvPreview?.sampleRows ??
                  geoPreview?.sampleRows.map((r) => [r.plotCode, r.deedHa, r.geometryType, r.synthetic])
                )?.map((row, i) => (
                  <tr key={i}>
                    {row.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Pratinjau hingga 8 baris. Stok koperasi tetap sama.</p>
          {geoPreview && (
            <button
              className="g-btn g-primary"
              disabled={!geoPreview.validGeometryCount}
              onClick={() => onApplyGeoJson(geoPreview.collection, fileName ?? "kebun.geojson")}
            >
              Tampilkan di peta
            </button>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { GeoFeatureCollection, GeoFeatureProps } from "@/lib/geo-preview";
import { GEO_STATUS_META } from "@/lib/stock-labels";
import type { GeoCheckStatus } from "@/lib/types";

const idDecimal = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getPolygonStyle(params: {
  status: GeoCheckStatus | undefined;
  isVisible: boolean;
  isSelected: boolean;
}): L.PathOptions {
  const { status, isVisible, isSelected } = params;

  if (isSelected) {
    return {
      color: "#0f172a",
      weight: 3,
      fillColor:
        status === "REVIEW"
          ? "#C67D24"
          : status === "UNKNOWN"
            ? "#64748B"
            : status === "CLEAR"
              ? "#1F4A3A"
              : "#38bdf8",
      fillOpacity: 0.72,
      dashArray: status === "UNKNOWN" ? "5, 4" : undefined,
    };
  }

  if (!isVisible) {
    return {
      color: "#cbd5e1",
      weight: 1,
      fillColor: "#e2e8f0",
      fillOpacity: 0.14,
    };
  }

  if (status === "CLEAR") {
    return {
      color: "#1F4A3A",
      weight: 1.5,
      fillColor: "#1F4A3A",
      fillOpacity: 0.42,
    };
  }

  if (status === "REVIEW") {
    return {
      color: "#9A5B13",
      weight: 2,
      fillColor: "#C67D24",
      fillOpacity: 0.5,
    };
  }

  if (status === "UNKNOWN") {
    return {
      color: "#334155",
      weight: 2,
      fillColor: "#64748B",
      fillOpacity: 0.42,
      dashArray: "5, 4",
    };
  }

  return {
    color: "#64748B",
    weight: 1,
    fillColor: "#94a3b8",
    fillOpacity: 0.22,
  };
}

export interface KebunMapProps {
  data: GeoFeatureCollection;
  statusByPlot: Record<string, GeoCheckStatus>;
  /** Jika diisi, poligon di luar daftar ini akan diredupkan (tetap terlihat konteksnya). */
  visiblePlotCodes?: string[];
  selectedPlot: string | null;
  /** Naikkan angka ini untuk memaksa peta zoom/pan ke selectedPlot. */
  focusToken?: number;
  onSelectPlot?: (plotCode: string) => void;
  heightClassName?: string;
}

export default function KebunMap({
  data,
  statusByPlot,
  visiblePlotCodes,
  selectedPlot,
  focusToken = 0,
  onSelectPlot,
  heightClassName = "h-[360px]",
}: KebunMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);
  const layersByCodeRef = useRef(new Map<string, L.Layer>());
  const onSelectPlotRef = useRef(onSelectPlot);
  const selectedPlotRef = useRef(selectedPlot);
  const lastFocusTokenRef = useRef(focusToken);
  const lastDataRef = useRef<GeoFeatureCollection | null>(null);

  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    onSelectPlotRef.current = onSelectPlot;
  }, [onSelectPlot]);

  useEffect(() => {
    selectedPlotRef.current = selectedPlot;
  }, [selectedPlot]);

  // 1. Inisialisasi peta Leaflet sekali saja
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const layersByCode = layersByCodeRef.current;

    const map = L.map(containerRef.current, {
      center: [4.63, 96.81],
      zoom: 14,
      scrollWheelZoom: false,
    });

    const tiles = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }
    );

    tiles.on("tileerror", () => {
      setTileError((prev) => (prev ? prev : true));
    });

    tiles.addTo(map);
    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      geoLayerRef.current = null;
      layersByCode.clear();
      lastDataRef.current = null;
    };
  }, []);

  // 2. Gambar ulang poligon saat data / status / filter berubah
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (geoLayerRef.current) {
      geoLayerRef.current.remove();
      geoLayerRef.current = null;
    }
    layersByCodeRef.current.clear();

    const visibleSet = visiblePlotCodes
      ? new Set(visiblePlotCodes.map((c) => c.toUpperCase()))
      : null;
    const activeCode = selectedPlotRef.current?.toUpperCase() ?? null;

    const geoLayer = L.geoJSON(data as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const props = (feature?.properties ?? {}) as GeoFeatureProps;
        const code = String(props.plot_code ?? "").trim().toUpperCase();
        const status = code ? statusByPlot[code] : undefined;
        const isVisible = visibleSet ? visibleSet.has(code) : true;
        return getPolygonStyle({
          status,
          isVisible,
          isSelected: Boolean(code && code === activeCode),
        });
      },
      onEachFeature: (feature, layer) => {
        const props = (feature?.properties ?? {}) as GeoFeatureProps;
        const code = String(props.plot_code ?? "").trim().toUpperCase();
        const labelCode = code || "(tanpa kode)";
        const status = code ? statusByPlot[code] : undefined;
        const statusText = status
          ? GEO_STATUS_META[status].label
          : "Belum ada lot sampel";
        const deedText =
          typeof props.deed_ha === "number" && Number.isFinite(props.deed_ha)
            ? `${idDecimal.format(props.deed_ha)} ha`
            : "Belum tersedia";
        const syntheticNote =
          props.synthetic === true ? " (sintetis)" : "";

        const linkHtml = code
          ? `<a href="/kebun/${encodeURIComponent(code)}" style="color:#1F4A3A;font-weight:600;text-decoration:underline;">Buka detail kebun ${escapeHtml(code)} &rarr;</a>`
          : "";

        layer.bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:170px;font-variant-numeric:tabular-nums;">
            <div style="font-weight:700;font-size:13px;color:#0f172a;">Kebun ${escapeHtml(labelCode)}${syntheticNote}</div>
            <div style="margin-top:4px;color:#475569;">Luas surat: <strong style="color:#0f172a;">${escapeHtml(deedText)}</strong></div>
            <div style="color:#475569;">Status: <strong style="color:#0f172a;">${escapeHtml(statusText)}</strong></div>
            ${linkHtml ? `<div style="margin-top:6px;">${linkHtml}</div>` : ""}
          </div>`
        );

        if (code) {
          layersByCodeRef.current.set(code, layer);
          layer.on("click", () => {
            onSelectPlotRef.current?.(code);
          });
        }
      },
    }).addTo(map);

    geoLayerRef.current = geoLayer;

    // Fit bounds otomatis saat sumber GeoJSON baru dimuat
    if (lastDataRef.current !== data) {
      lastDataRef.current = data;
      const targetLayer =
        activeCode && layersByCodeRef.current.has(activeCode)
          ? layersByCodeRef.current.get(activeCode)
          : null;

      if (
        targetLayer &&
        "getBounds" in targetLayer &&
        typeof (targetLayer as L.Polygon).getBounds === "function"
      ) {
        const b = (targetLayer as L.Polygon).getBounds();
        if (b.isValid()) {
          map.fitBounds(b, { maxZoom: 17, padding: [32, 32] });
        }
      } else {
        const bounds = geoLayer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [20, 20] });
        }
      }
    }
  }, [data, statusByPlot, visiblePlotCodes]);

  // 3. Perbarui highlight & zoom saat selectedPlot / focusToken berubah
  useEffect(() => {
    const map = mapRef.current;
    const geoLayer = geoLayerRef.current;
    if (!map || !geoLayer) return;

    const visibleSet = visiblePlotCodes
      ? new Set(visiblePlotCodes.map((c) => c.toUpperCase()))
      : null;
    const activeCode = selectedPlot?.toUpperCase() ?? null;

    geoLayer.eachLayer((layer) => {
      if (!(layer instanceof L.Path)) return;
      const feat = (layer as L.Layer & { feature?: GeoJSON.Feature }).feature;
      const props = (feat?.properties ?? {}) as GeoFeatureProps;
      const code = String(props.plot_code ?? "").trim().toUpperCase();
      const status = code ? statusByPlot[code] : undefined;
      const isVisible = visibleSet ? visibleSet.has(code) : true;
      const isSelected = Boolean(code && code === activeCode);

      layer.setStyle(getPolygonStyle({ status, isVisible, isSelected }));
      if (isSelected) {
        layer.bringToFront();
      }
    });

    if (focusToken !== lastFocusTokenRef.current) {
      lastFocusTokenRef.current = focusToken;
      if (activeCode) {
        const target = layersByCodeRef.current.get(activeCode);
        if (
          target &&
          "getBounds" in target &&
          typeof (target as L.Polygon).getBounds === "function"
        ) {
          const b = (target as L.Polygon).getBounds();
          if (b.isValid()) {
            map.fitBounds(b, { maxZoom: 17, padding: [28, 28] });
          }
          target.openPopup();
        }
      } else {
        const bounds = geoLayer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [20, 20] });
        }
      }
    }
  }, [selectedPlot, focusToken, statusByPlot, visiblePlotCodes]);

  function handleResetView() {
    const map = mapRef.current;
    const geoLayer = geoLayerRef.current;
    if (!map || !geoLayer) return;
    const bounds = geoLayer.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [20, 20] });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] bg-[#1F4A3A]/70" />
            CLEAR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] bg-[#C67D24]/75" />
            REVIEW
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] border border-dashed border-[#334155] bg-[#64748B]/45" />
            UNKNOWN (garis putus)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] bg-[#CBD5E1]/70" />
            Belum ada lot sampel
          </span>
        </div>

        <button
          type="button"
          onClick={handleResetView}
          className="rounded-lg bg-[#F5F6F8] px-3 py-1.5 text-xs font-semibold text-[#475569] transition hover:bg-[#E9ECEF] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4A3A]"
        >
          Reset zoom peta
        </button>
      </div>

      {tileError && (
        <p className="rounded-xl bg-[#FDF5E8] px-3.5 py-2 text-xs text-[#9A5B13]">
          Latar peta OpenStreetMap belum bisa dimuat (mungkin offline atau
          dibatasi jaringan). Poligon kebun dan tabel di bawah tetap aktif.
        </p>
      )}

      <div
        ref={containerRef}
        className={`relative z-0 isolate w-full overflow-hidden rounded-xl bg-[#F1F3F6] ${heightClassName}`}
        aria-label="Peta poligon kebun interaktif"
      />
    </div>
  );
}

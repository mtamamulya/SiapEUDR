"use client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { Layers, Scan } from "@/components/ikon";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import type { GeoCheckStatus } from "@/lib/types";
import { GEO_STATUS_META } from "@/lib/stock-labels";

export interface KebunMapProps {
  data: GeoFeatureCollection;
  simulated: boolean;
  statusByPlot: Record<string, GeoCheckStatus>;
  visiblePlotCodes?: string[];
  selectedPlot: string | null;
  focusToken?: number;
  onSelectPlot?: (code: string | null) => void;
}

const plotCode = (feature?: GeoJSON.Feature) =>
  String(feature?.properties?.plot_code ?? "")
    .trim()
    .toUpperCase();
const demoBounds: L.LatLngBoundsExpression = [
  [4.59, 96.77],
  [4.67, 96.85],
];
const palette = { CLEAR: "#167456", REVIEW: "#c47b11", UNKNOWN: "#586c80" };
function style(status: GeoCheckStatus | undefined, visible: boolean, selected: boolean): L.PathOptions {
  const color = status ? palette[status] : "#92a0a1";
  return {
    color: selected ? "#0a342b" : visible ? color : "#97a89f",
    weight: selected ? 3 : visible ? 1.5 : 0.7,
    fillColor: color,
    fillOpacity: selected ? 0.88 : visible ? 0.62 : 0.08,
    interactive: visible,
    dashArray: status === "UNKNOWN" ? "4 3" : "",
  };
}

function frame(instance: L.Map, geo: L.GeoJSON, selectedPlot: string | null) {
  const target = geo
    .getLayers()
    .find((l) => l instanceof L.Polygon && plotCode(l.feature) === selectedPlot);
  const bounds = target instanceof L.Polygon ? target.getBounds() : geo.getBounds();
  if (!bounds.isValid()) {
    instance.setView([4.63, 96.81], 14);
    return;
  }
  // Keep the outer plots clear of the layer switch, scale and zoom buttons.
  instance.fitBounds(bounds, {
    maxZoom: target ? 17.5 : 18,
    paddingTopLeft: [54, 56],
    paddingBottomRight: [54, 32],
    animate: false,
  });
}

export default function KebunMap({
  data,
  simulated,
  statusByPlot,
  visiblePlotCodes,
  selectedPlot,
  focusToken = 0,
  onSelectPlot,
}: KebunMapProps) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const plots = useRef<L.GeoJSON | null>(null);
  const onSelect = useRef(onSelectPlot);
  const selectedRef = useRef(selectedPlot);
  const allowTiles = simulated && process.env.NEXT_PUBLIC_OSM_TILES === "true";
  const [tiles, setTiles] = useState(false);
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    onSelect.current = onSelectPlot;
    selectedRef.current = selectedPlot;
  }, [onSelectPlot, selectedPlot]);

  useEffect(() => {
    const node = host.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const instance = L.map(node, {
      scrollWheelZoom: false,
      zoomSnap: 0.25,
      maxZoom: 20,
      zoomAnimation: !reduced,
      fadeAnimation: !reduced,
      zoomControl: false,
      attributionControl: false,
    });
    instance.setView([4.63, 96.81], 14);
    map.current = instance;
    L.control
      .zoom({ position: "bottomright", zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" })
      .addTo(instance);
    L.control.attribution({ prefix: false, position: "bottomleft" }).addTo(instance);
    L.control.scale({ imperial: false, maxWidth: 76, position: "bottomleft" }).addTo(instance);
    if (simulated)
      L.imageOverlay("/assets/gayo/terrain.svg", demoBounds, {
        interactive: false,
        pane: "tilePane",
        zIndex: 0,
      }).addTo(instance);
    // Resize after the list/map tab becomes visible. Keep the last user-selected zoom.
    let hidden = !node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (!node.clientWidth) {
        hidden = true;
        return;
      }
      instance.invalidateSize({ pan: false });
      if (hidden && plots.current) {
        frame(instance, plots.current, selectedRef.current);
      }
      hidden = false;
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
      plots.current = null;
    };
  }, [simulated]);

  useEffect(() => {
    if (!allowTiles || !tiles || !map.current) return;
    const base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxNativeZoom: 19,
      maxZoom: 20,
    });
    base.on("tileerror", () => {
      setTiles(false);
      setTileError(true);
    });
    base.addTo(map.current);
    return () => {
      base.off("tileerror");
      base.remove();
    };
  }, [allowTiles, tiles]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const geo = L.geoJSON(data as unknown as GeoJSON.GeoJsonObject, {
      onEachFeature: (feature, layer) => {
        const code = plotCode(feature);
        if (!code) return;
        const text = document.createElement("span");
        const ha = feature.properties?.deed_ha;
        text.textContent =
          "Kebun " +
          code +
          (typeof ha === "number" ? " · " + ha.toLocaleString("id-ID") + " ha" : "") +
          (statusByPlot[code] ? " · " + GEO_STATUS_META[statusByPlot[code]].shortLabel : "");
        layer.bindTooltip(text, { direction: "top", sticky: true });
        layer.on("click", () => onSelect.current?.(code));
      },
    }).addTo(instance);
    plots.current = geo;
    return () => {
      geo.remove();
      plots.current = null;
    };
  }, [data, statusByPlot]);

  useEffect(() => {
    const visible = visiblePlotCodes ? new Set(visiblePlotCodes.map((c) => c.toUpperCase())) : null;
    plots.current?.eachLayer((layer) => {
      if (!(layer instanceof L.Path)) return;
      const code = plotCode((layer as L.Polygon).feature);
      const active = code === selectedPlot;
      const allowed = !visible || visible.has(code);
      layer.setStyle(style(statusByPlot[code], allowed, active));
      const el = layer.getElement();

      if (el instanceof SVGElement) el.style.pointerEvents = allowed ? "auto" : "none";
      if (active) layer.bringToFront();
    });
  }, [data, statusByPlot, visiblePlotCodes, selectedPlot]);

  useEffect(() => {
    const instance = map.current,
      geo = plots.current;
    if (!instance || !geo || !host.current?.clientWidth) return;
    instance.invalidateSize({ pan: false });
    frame(instance, geo, selectedPlot);
  }, [data, focusToken, selectedPlot, statusByPlot]);

  function reset() {
    if (map.current && plots.current) {
      frame(map.current, plots.current, onSelect.current ? null : selectedPlot);
    }
    onSelect.current?.(null);
  }
  return (
    <>
      <div className="w-mapstage">
        <div ref={host} className="w-leaflet" aria-label="Peta poligon kebun interaktif" role="region" />
        {allowTiles && <button
          className="w-maplayer"
          onClick={() => {
            setTiles(!tiles);
            setTileError(false);
          }}
          aria-pressed={tiles}
          aria-label="Lapisan peta jalan"
          title="Tampilkan atau sembunyikan peta jalan"
        >
          <Layers size={16} />
          {tiles ? "Peta jalan" : simulated ? "Simulasi" : "Poligon"}
        </button>}
        <button
          className="w-mapreset"
          onClick={reset}
          aria-label="Atur ulang peta"
          title="Atur ulang peta"
        >
          <Scan size={19} />
        </button>
      </div>
      {tileError && (
        <p role="status" className="w-annotation">
          Peta jalan tidak tersedia. Poligon tetap bisa dipilih.
        </p>
      )}
      <div className="w-legend">
        <span title="CLEAR">
          <i />
          Tanpa sinyal
        </span>
        <span title="REVIEW">
          <i />
          Perlu tinjauan
        </span>
        <span title="UNKNOWN">
          <i />
          Data terbatas
        </span>
        {onSelectPlot &&
          data.features.some(
            (f) => !statusByPlot[String(f.properties?.plot_code ?? "").toUpperCase()],
          ) && (
            <span>
              <i />
              Tanpa data
            </span>
          )}
      </div>
    </>
  );
}

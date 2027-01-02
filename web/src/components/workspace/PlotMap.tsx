"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { KebunMapProps } from "../KebunMap";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import { USE_TEAM, USE_LOCAL_MAP } from "@/lib/api";

function LoadingMap() {
  return (
    <div className="w-mapempty" role="status">
      Memuat peta kebun…
    </div>
  );
}
const KebunMap = dynamic(() => import("../KebunMap"), { ssr: false, loading: LoadingMap });

export function useGeo(only?: string) {
  const [geo, setGeo] = useState<GeoFeatureCollection>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!USE_TEAM && !USE_LOCAL_MAP) return;
    const controller = new AbortController();
    const load = USE_TEAM
      ? import("@/lib/api/team").then(({teamMap}) => teamMap(controller.signal, only))
      : fetch("/data/kebun-demo.geojson", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      });
    load.then((data: GeoFeatureCollection) => {
        if (!controller.signal.aborted) setGeo(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Peta kebun gagal dimuat.");
      });
    return () => controller.abort();
  }, [only]);
  return {
    geo,
    geoError: USE_LOCAL_MAP || USE_TEAM ? error : "Peta kebun belum tersedia. Impor GeoJSON untuk pratinjau lokal.",
  };
}

export function PlotMap({
  data,
  error,
  ...rest
}: Omit<KebunMapProps, "data"> & { data?: GeoFeatureCollection; error: string }) {
  if (!data) return error ? <p className="w-mapempty">{error}</p> : <LoadingMap />;
  return <KebunMap key={rest.simulated ? "demo" : "file"} {...rest} data={data} />;
}

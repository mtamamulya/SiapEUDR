"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { KebunMapProps } from "../KebunMap";
import type { GeoFeatureCollection } from "@/lib/geo-preview";
import { IS_SYNTHETIC } from "@/lib/api";

function LoadingMap() {
  return (
    <div className="w-mapempty" role="status">
      Memuat peta kebun…
    </div>
  );
}
const KebunMap = dynamic(() => import("../KebunMap"), { ssr: false, loading: LoadingMap });

export function useGeo() {
  const [geo, setGeo] = useState<GeoFeatureCollection>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!IS_SYNTHETIC) return;
    const controller = new AbortController();
    fetch("/data/kebun-demo.geojson", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setGeo(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Peta simulasi gagal dimuat.");
      });
    return () => controller.abort();
  }, []);
  return {
    geo,
    geoError: IS_SYNTHETIC ? error : "Peta kebun belum tersedia. Impor GeoJSON untuk pratinjau lokal.",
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

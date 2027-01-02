"use client";
import { useParams } from "next/navigation";
import { useCallback, Suspense } from "react";
import { MapPin, Info } from "lucide-react";
import { getLots, getPlotCheck, IS_SYNTHETIC, USE_LOCAL_MAP } from "@/lib/api";
import { GEO_STATUS_META, EVIDENCE_STATUS_LABEL } from "@/lib/stock-labels";
import { formatDateId, formatKg } from "@/lib/format";
import { Heading, Status, Loading, Unavailable, useResource } from "@/components/workspace/Common";
import { PlotMap, useGeo } from "@/components/workspace/PlotMap";
import Link from "next/link";
import { ApiError } from "@/lib/types";
import { total } from "@/components/overview/shared";

const measure = (v: number | null, unit = " ha") =>
  v === null
    ? "Belum tersedia"
    : new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(v) + unit;
function Plot({ code }: { code: string }) {
  const load = useCallback(async () => {
    try {
      const [check, lots] = await Promise.all([getPlotCheck(code), getLots()]);
      if (check.plot_code !== code || check.synthetic !== IS_SYNTHETIC) {
        throw new Error("Kode kebun atau sumber pemeriksaan tidak sesuai.");
      }
      return {
        notFound: false as const,
        check,
        lots: lots.filter((l) => l.plot_code.toUpperCase() === code),
      };
    } catch (err) {
      if (
        (err instanceof ApiError && err.status === 404) ||
        (err instanceof Error && /kode kebun tidak ditemukan/i.test(err.message))
      ) {
        return { notFound: true as const };
      }
      throw err;
    }
  }, [code]);
  const { data, failed, retry } = useResource(load);
  const { geo, geoError } = useGeo(code);
  if (failed)
    return (
      <Unavailable message={"Detail kebun " + code + " belum tersedia"} retry={retry}>
        <Link className="g-link" href="/stok">
          Kembali ke stok
        </Link>
      </Unavailable>
    );
  if (!data) return <Loading />;
  if (data.notFound)
    return (
      <div className="workspace">
        <Heading title={"Kebun " + code} back={["/stok", "Stok & kebun"]} subtitle="Data kebun" />
        <Unavailable message="Kode kebun tidak ditemukan">
          <p>Kode kebun {code} tidak ditemukan dalam data koperasi.</p>
          <Link className="g-btn g-primary" href="/stok">
            Kembali ke stok
          </Link>
        </Unavailable>
      </div>
    );
  const { check, lots } = data;
  const status = check.status;
  const geoFound = geo?.features.some((f) => f.properties?.plot_code === code);
  return (
    <div className="workspace">
      <Heading
        title={"Kebun " + code}
        back={["/stok", "Stok & kebun"]}
        subtitle={
          <>
            <MapPin size={16} />
            {[check.source, check.year].filter(Boolean).join(" · ") || "Sumber belum tersedia"}
          </>
        }
        actions={
          <Status group={status === "CLEAR" ? "ready" : status === "REVIEW" ? "missing" : "allocated"}>
            {GEO_STATUS_META[status].label}
          </Status>
        }
      />
      <div className="w-plotgrid">
        <section className="g-panel w-mapbox">
          <header className="g-flex w-blockhead">
            <h2>Batas kebun</h2>
            <span className="w-caption">{check.synthetic ? "Poligon simulasi" : code}</span>
          </header>
          <PlotMap
            data={geoFound ? geo : undefined}
            error={geo && !geoFound ? "Batas kebun belum tersedia." : geoError}
            simulated={USE_LOCAL_MAP}
            selectedPlot={code}
            statusByPlot={{ [code]: status }}
            visiblePlotCodes={[code]}
          />
        </section>
        <section className="g-panel w-measures">
          <h2>Pemeriksaan kebun</h2>
          <dl className="g-rows">
            {[
              ["Luas surat", measure(check.deed_ha)],
              ["Luas poligon", measure(check.polygon_ha)],
              ["Cakupan peta", measure(check.coverage_pct, "%")],
              ["Tutupan tahun 2020", measure(check.cover_2020_ha)],
              ["Kehilangan setelah 2020", measure(check.loss_after_2020_ha)],
              ["Tumpang tindih", measure(check.overlap_ha)],
            ].map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {check.hold_reason && <p className="w-alert">{check.hold_reason}</p>}
          <p className="w-note">
            <Info size={17} />
            Peta membantu penyaringan awal. Pengurus tetap perlu memeriksa bukti asal dan status setiap
            lot.
          </p>
        </section>
      </div>
      <section className="g-panel w-linked">
        <header className="g-flex w-blockhead">
          <h2>
            Lot terkait <small>{lots.length}</small>
          </h2>
          {formatKg(total(lots))}
        </header>
        {lots.length === 0 ? (
          <p className="w-annotation">Belum ada lot yang terhubung.</p>
        ) : (
          lots.map((l) => (
            <div key={l.id}>
              <strong>
                {l.lot_code} · {formatKg(l.weight_kg)}
              </strong>
              <span>Petani {l.farmer_code}</span>
              <span>Siap {formatDateId(l.ready_on)}</span>
              <span>Bukti asal · {EVIDENCE_STATUS_LABEL[l.evidence_status]}</span>
              <Status group={l.group} />
            </div>
          ))
        )}
      </section>
    </div>
  );
}
function Detail() {
  const id = useParams<{ id: string }>().id;
  const code = decodeURIComponent(id).toUpperCase();
  return <Plot key={code} code={code} />;
}
export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Detail />
    </Suspense>
  );
}

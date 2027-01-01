"""Sumber demo tunggal untuk B01, alat A02, rencana K03, dan tampilan C02."""
import csv
import hashlib
import json
from functools import lru_cache

from shapely.geometry import Point, shape

from agent import a01
from agent.a02.checks import ROOT, DemoTools
from agent.a03.service import digest, read_demo
from api.batch import validate
from geo.screening import check_synthetic_plots

DATA = ROOT / "data"
FILES = tuple(DATA / name for name in (
    "kebun-demo.geojson", "simulasi-tutupan-2020.tif", "simulasi-tahun-hilang.tif",
    "stok-demo.csv", "riwayat-panen.csv",
))


def version():
    return digest([hashlib.sha256(file.read_bytes()).hexdigest() for file in FILES])


@lru_cache(maxsize=2)
def screen(layer):
    features = json.loads(FILES[0].read_text(encoding="utf-8-sig"))["features"]
    if not features or any(f["properties"].get("synthetic") is not True for f in features):
        raise ValueError("Khusus poligon simulasi")
    checks = check_synthetic_plots(features, FILES[1], FILES[2])
    if layer != version():
        raise ValueError("Versi peta berubah saat pemeriksaan")
    return ({r["plot_code"]:r for r in checks},
            {f["properties"]["plot_code"]:shape(f["geometry"]) for f in features})


class Source:
    def __init__(self):
        self.layer = version()
        self.checks, self.polygons = screen(self.layer)
        self.start = json.loads((ROOT/"contoh-integrasi.json").read_text(
            encoding="utf-8-sig"))["create_order"]["start_on"]
        self.rows = validate(FILES[3].read_bytes(), self.checks, self.start)
        if {row["plot_code"] for row in self.rows.values()} != self.checks.keys():
            raise ValueError("Relasi stok dan poligon sintetis tidak lengkap")
        self.history = {}
        with FILES[4].open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                if row["source"] != "SYNTHETIC":
                    raise ValueError("Riwayat di luar simulasi")
                self.history.setdefault(row["plot_code"], {})[row["season"]] = int(row["kg"])

    def current(self):
        if version() != self.layer:
            raise ValueError("STALE_STATE: versi data berubah, ulangi pemeriksaan")

    def read(self, order):
        return read_demo(order, Tools(self))

    def plot(self, code):
        self.current()
        r = self.checks[code]
        return dict(plot_code=code, deed_ha=r["deed_area_ha"], polygon_ha=r["plot_area_ha"],
                    status=r["status"], coverage_pct=r["overlap"]["coverage_pct"],
                    cover_2020_ha=r["forest_2020"]["signal_ha"],
                    loss_after_2020_ha=r["loss"]["signal_ha"], overlap_ha=r["overlap"]["signal_ha"],
                    hold_reason=", ".join(r["reasons"]) or None,
                    source="Simulasi B01 · " + r["forest_2020"]["source"] + " + " + r["loss"]["source"],
                    year="Tutupan 2020 dan kehilangan setelah 2020", synthetic=True)

    def get_plot_history(self, code):
        r = self.plot(code)
        return {"luas_surat_ha":r["deed_ha"], "perkiraan_poligon_ha":round(r["polygon_ha"], 3),
                "panen_kg":self.history[code].copy(), "geo_status":r["status"]}

    def context(self, row):
        code = row["plot_code"]
        # The standalone A01 fixture uses a QA snapshot. The integrated path
        # uses the current raster check, with order totals supplied by Workspace.
        info = self.get_plot_history(code)
        info.update(current_date=self.start,
                    mentions_prior_point=a01.prior_point(row["balasan"]),
                    guard_instruction=a01.requests_decision(row["balasan"]),
                    guard_other_location=a01.separate_location(row["balasan"]))
        if bool(row["lon"]) != bool(row["lat"]):
            raise ValueError("Koordinat tidak lengkap")
        if row["lon"]:
            x, y = float(row["lon"]), float(row["lat"])
            if not (-180 <= x <= 180 and -90 <= y <= 90):
                raise ValueError("Koordinat di luar rentang")
            point = Point(x, y)
            info["pin_di_luar_kotak_pembatas"] = not self.polygons[code].envelope.covers(point)
            info["pin_dalam_poligon"] = self.polygons[code].covers(point)
        return info


class Tools(DemoTools):
    """Stok impor awal K03, dengan status peta dari kedua TIFF."""
    def __init__(self, source):
        super().__init__()
        self.source = source
        self.layer_version = source.layer

    def get_inventory(self, order_id, version):
        self.source.current()
        self.calls.append("get_inventory")
        self.stock = self.source.rows
        # A04 advances the six missing lots to v2 only after manager review.
        lots = [dict(lot_id=k,version=1,kg=int(r["kg"]),reserved=bool(r["reserved_ref"]),
                     plot_id=r["plot_code"],commodity=r["commodity"],grade=r["grade"],
                     risk_flag=r["risk_flag"]) for k,r in self.stock.items()]
        self.layers = {k:r["status"] for k,r in self.source.checks.items()}
        if any(r["plot_id"] not in self.layers for r in lots):
            raise ValueError("Kebun belum diperiksa")
        self.snapshot_id = digest([order_id, version, lots, self.layer_version, self.layers])
        return dict(snapshot_id=self.snapshot_id,lots=lots,total_kg=sum(r["kg"] for r in lots))

    def check_forest_overlap(self, plot_ids, layer_version):
        self.calls.append("check_forest_overlap")
        if layer_version != self.layer_version:
            raise ValueError("Versi layer berbeda")
        self.source.current()
        result = {}
        for code in plot_ids:
            r = self.source.checks[code]
            result[code] = dict(status=r["status"], overlap_ha=r["overlap"]["signal_ha"],
                                coverage=r["overlap"]["coverage_pct"], reason=", ".join(r["reasons"]))
        return result

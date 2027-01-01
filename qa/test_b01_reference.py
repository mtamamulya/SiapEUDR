"""Repeat the B01 import and screening checks against the downloaded source rasters."""

from collections import Counter
import json
from math import ceil, floor
import os
from pathlib import Path
import unittest

from geopandas import GeoSeries
import numpy as np
import rasterio
from rasterio.transform import xy
from rasterio.windows import Window, from_bounds
from shapely.geometry import box, mapping, shape

from geo.reference import check_hansen_plots, check_jrc_plots


SOURCE_DIR = os.environ.get("SIAPEUDR_B01_REFERENCE_DIR")
ROOT = Path(__file__).resolve().parents[1]
CONTROL_CODES = {"P001", "P091", "P092", "P093", "P094", "P095"}


def _pixel_area(raster, polygon, target, datamask=None):
    """Cross-check by clipping each qualifying pixel individually."""
    window = from_bounds(*polygon.bounds, transform=raster.transform)
    left = floor(window.col_off)
    top = floor(window.row_off)
    width = ceil(window.col_off + window.width) - left
    height = ceil(window.row_off + window.height) - top
    subset = Window(left, top, width, height)
    qualifying = target(raster.read(1, window=subset))
    if datamask is not None:
        qualifying &= datamask.read(1, window=subset) == 1
    transform = raster.window_transform(subset)
    cells = []
    for row, col in np.argwhere(qualifying):
        west, south = xy(transform, int(row), int(col), offset="ll")
        east, north = xy(transform, int(row), int(col), offset="ur")
        cells.append(polygon.intersection(box(west, south, east, north)))
    return GeoSeries(cells, crs="EPSG:4326").to_crs("EPSG:32647").area.sum() / 10_000 if cells else 0.0


@unittest.skipUnless(SOURCE_DIR, "Tetapkan SIAPEUDR_B01_REFERENCE_DIR untuk uji peta asli.")
class ReferenceRasterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data = Path(SOURCE_DIR)
        cls.jrc = data / "JRC_GFC2020_V4_Gayo.tif"
        cls.loss = data / "Hansen_GFC-2025-v1.13_lossyear_10N_090E.tif"
        cls.mask = data / "Hansen_GFC-2025-v1.13_datamask_10N_090E.tif"
        collection = json.loads((ROOT / "data/kebun-demo.geojson").read_text(encoding="utf-8"))
        cls.features = collection["features"]

    def test_jrc_plots_and_positive_native_pixel(self):
        report = check_jrc_plots(self.features, self.jrc)
        self.assertEqual(len(report["plots"]), 100)
        self.assertTrue(all(row["coverage_pct"] == 100 for row in report["plots"]))
        controls = {row["plot_code"]: row for row in report["plots"] if row["plot_code"] in CONTROL_CODES}
        with rasterio.open(self.jrc) as forest:
            for feature in self.features:
                code = feature["properties"]["plot_code"]
                if code in controls:
                    area = _pixel_area(forest, shape(feature["geometry"]), lambda pixels: pixels == 1)
                    self.assertAlmostEqual(controls[code]["signal_ha"], area, places=5)
            row, col = (int(index) for index in np.argwhere(forest.read(1) == 1)[0])
            west, south = xy(forest.transform, row + 0.75, col + 0.25, offset="ul")
            east, north = xy(forest.transform, row + 0.25, col + 0.75, offset="ul")
        control = {"type": "Feature", "properties": {"plot_code": "JRC-FOREST", "deed_ha": 1},
                   "geometry": json.loads(json.dumps(mapping(box(west, south, east, north))))}
        positive, = check_jrc_plots([control], self.jrc)["plots"]
        self.assertEqual(positive["source_status"], "REVIEW")
        self.assertAlmostEqual(positive["signal_ha"], positive["plot_area_ha"], places=6)
        print("JRC V4", dict(Counter(row["source_status"] for row in report["plots"])))

    def test_hansen_plots_match_independent_native_pixel_areas(self):
        report = check_hansen_plots(self.features, self.loss, self.mask)
        by_code = {row["plot_code"]: row for row in report["plots"]}
        self.assertEqual(len(by_code), 100)
        self.assertTrue(all(row["coverage_pct"] == 100 for row in by_code.values()))
        self.assertTrue(any(row["source_status"] == "REVIEW" for row in by_code.values()))
        with rasterio.open(self.loss) as loss, rasterio.open(self.mask) as mask:
            for feature in self.features:
                code = feature["properties"]["plot_code"]
                polygon = shape(feature["geometry"])
                area = _pixel_area(loss, polygon, lambda pixels: (pixels > 20) & (pixels <= 25), mask)
                self.assertAlmostEqual(by_code[code]["signal_ha"], area, places=5, msg=code)
                self.assertEqual(by_code[code]["source_status"], "REVIEW" if area > 1e-8 else "CLEAR", code)
        print("Hansen v1.13", dict(Counter(row["source_status"] for row in report["plots"])))

    def test_outside_downloaded_rasters_stays_unknown(self):
        # A geometry just east of the Hansen tile is also outside the local JRC crop.
        outside = {"type": "Feature", "properties": {"plot_code": "OUTSIDE", "deed_ha": 1},
                   "geometry": json.loads(json.dumps(mapping(box(100.01, 4.62, 100.011, 4.621))))}
        jrc, = check_jrc_plots([outside], self.jrc)["plots"]
        hansen, = check_hansen_plots([outside], self.loss, self.mask)["plots"]
        for row in (jrc, hansen):
            self.assertEqual(row["source_status"], "UNKNOWN")
            self.assertEqual(row["coverage_pct"], 0)
            self.assertIsNone(row["signal_ha"])

    def test_hansen_rejects_swapped_reference_files(self):
        with self.assertRaisesRegex(ValueError, "Layer.*tertukar"):
            check_hansen_plots(self.features[-6:], self.mask, self.loss)

    def test_jrc_rejects_incompatible_grid(self):
        with self.assertRaisesRegex(ValueError, "resolusi"):
            check_jrc_plots(self.features[-6:], self.mask)

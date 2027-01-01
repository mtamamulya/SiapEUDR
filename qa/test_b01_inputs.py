"""Offline B01 synthetic input checks. No GIS projection or real data here."""

from collections import Counter
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest

from PIL import Image

from geo.screening import check_synthetic_plots, validate_synthetic_inputs
from qa.validasi_demo import audit_inputs, rows, unique


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
FOREST = DATA / "simulasi-tutupan-2020.tif"
LOSS = DATA / "simulasi-tahun-hilang.tif"


class SyntheticInputTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.features = json.loads((DATA / "kebun-demo.geojson").read_text(encoding="utf-8"))["features"]

    def test_all_demo_geometries_and_fixture_codes(self):
        plots = validate_synthetic_inputs(iter(self.features), FOREST, LOSS)
        self.assertEqual(len(plots), 100)
        self.assertTrue(all(polygon.is_valid for _, polygon, _ in plots))

    def test_duplicate_codes_rejected_by_public_function(self):
        plot = self.features[0]
        with self.assertRaisesRegex(ValueError, "duplikat"):
            check_synthetic_plots([plot, deepcopy(plot)], FOREST, LOSS)

    def test_ambiguous_codes_rejected(self):
        plot = deepcopy(self.features[0])
        plot["properties"]["plot_code"] += " "
        with self.assertRaisesRegex(ValueError, "Spasi"):
            check_synthetic_plots([plot], FOREST, LOSS)

    def test_invalid_polygon_stops_before_raster_work(self):
        plot = deepcopy(self.features[0])
        plot["geometry"]["coordinates"][0].pop()
        with self.assertRaisesRegex(ValueError, "tertutup"):
            check_synthetic_plots([plot], FOREST, LOSS)

    def test_same_or_reversed_layers_rejected(self):
        for forest, loss, cause in ((FOREST, FOREST, "berbeda"), (LOSS, FOREST, "tutupan")):
            with self.subTest(cause=cause), self.assertRaisesRegex(ValueError, cause):
                check_synthetic_plots(self.features[:1], forest, loss)

    def test_renamed_forest_cannot_supply_loss_years(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            copy = Path(folder) / "tahun.tif"
            copy.write_bytes(FOREST.read_bytes())
            with self.assertRaisesRegex(ValueError, "piksel kehilangan"):
                check_synthetic_plots(self.features[:1], FOREST, copy)

    def test_unmarked_test_image_refused(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            unknown = Path(folder) / "uji.tif"
            Image.new("L", (400, 400), color=0).save(unknown)
            with self.assertRaisesRegex(ValueError, "bertanda sintetis"):
                check_synthetic_plots(self.features[:1], unknown, LOSS)

    def test_fixture_pixel_counts_against_qa_key(self):
        # An independent check for axis-aligned demo rectangles, not a GIS fallback.
        _, _, checks, _, _ = audit_inputs(ROOT)
        key = unique(rows(ROOT / "qa/kunci-spasial.csv"), "plot_code")
        self.assertEqual(checks.keys(), key.keys())
        fields = ("pixels", "valid_pixels", "forest_pixels", "loss_after_2020_pixels", "overlap_pixels")
        for code, (counts, status) in checks.items():
            with self.subTest(code=code):
                self.assertEqual(counts, [int(key[code][f]) for f in fields])
                self.assertEqual(status, key[code]["expected_status"])
        self.assertEqual(Counter(status for _, status in checks.values()),
                         {"CLEAR": 95, "REVIEW": 4, "UNKNOWN": 1})

"""Acceptance checks for the B01 synthetic plots and raster boundaries."""

from copy import deepcopy
import json
from pathlib import Path
import unittest

from geo.screening import check_synthetic_plots


DATA = Path(__file__).resolve().parents[1] / "data"
FOREST = DATA / "simulasi-tutupan-2020.tif"
LOSS = DATA / "simulasi-tahun-hilang.tif"
CONTROLS = ("P001", "P091", "P092", "P093", "P094", "P095")


class ScreeningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        features = json.loads((DATA / "kebun-demo.geojson").read_text(encoding="utf-8"))["features"]
        cls.features = {feature["properties"]["plot_code"]: feature for feature in features}
        results = check_synthetic_plots((cls.features[code] for code in CONTROLS), FOREST, LOSS)
        cls.results = {result["plot_code"]: result for result in results}

    def test_year_2020_is_excluded_from_loss_signal(self):
        control = self.results["P001"]
        self.assertEqual(control["status"], "CLEAR")
        self.assertFalse(control["hold"])
        self.assertEqual(control["loss"]["coverage_pct"], 100)
        self.assertEqual(control["loss"]["signal_ha"], 0)
        self.assertAlmostEqual(control["loss"]["loss_by_year_ha"]["2020"], 0.307, places=3)

    def test_cover_loss_and_overlap_areas_are_separate(self):
        expected = {
            "P091": (0.614, 0, 0, ["FOREST_2020"], set()),
            "P092": (0.614, 0.614, 0.307, ["FOREST_2020", "LOSS_AFTER_2020"], {"2023"}),
            "P093": (0, 0.307, 0, ["LOSS_AFTER_2020"], {"2022"}),
        }
        for code, (forest_ha, loss_ha, overlap_ha, reasons, years) in expected.items():
            with self.subTest(plot=code):
                result = self.results[code]
                self.assertEqual(result["status"], "REVIEW")
                self.assertTrue(result["hold"])
                self.assertEqual(result["reasons"], reasons)
                self.assertEqual(set(result["loss"]["loss_by_year_ha"]), years)
                for layer, area in (("forest_2020", forest_ha), ("loss", loss_ha), ("overlap", overlap_ha)):
                    self.assertEqual(result[layer]["coverage_pct"], 100)
                    self.assertAlmostEqual(result[layer]["signal_ha"], area, places=3)

    def test_nodata_in_one_layer_holds_the_plot(self):
        result = self.results["P094"]
        self.assertEqual(result["status"], "UNKNOWN")
        self.assertTrue(result["hold"])
        self.assertEqual(result["reasons"], ["LOSS_INCOMPLETE_COVERAGE"])
        self.assertEqual(result["forest_2020"]["coverage_pct"], 100)
        self.assertEqual(result["forest_2020"]["signal_ha"], 0)
        for layer in ("loss", "overlap"):
            self.assertEqual(result[layer]["coverage_pct"], 0)
            self.assertIsNone(result[layer]["signal_ha"])

    def test_deed_area_mismatch_is_held(self):
        result = self.results["P095"]
        self.assertEqual(result["status"], "REVIEW")
        self.assertTrue(result["hold"])
        self.assertEqual(result["reasons"], ["AREA_MISMATCH"])
        self.assertAlmostEqual(result["plot_area_ha"], 1.228, places=3)
        self.assertEqual(result["deed_area_ha"], 2.5)
        self.assertAlmostEqual(result["deed_difference_pct"], 50.89, places=2)

    def test_partial_and_absent_raster_coverage(self):
        for offset, coverage_pct in ((0.00102, 48), (0.002, 0)):
            with self.subTest(coverage=coverage_pct):
                feature = deepcopy(self.features["P001"])
                ring = feature["geometry"]["coordinates"][0]
                for position in ring:
                    position[0] -= offset
                result, = check_synthetic_plots([feature], FOREST, LOSS)
                self.assertEqual(result["status"], "UNKNOWN")
                self.assertTrue(result["hold"])
                for layer in ("forest_2020", "loss", "overlap"):
                    self.assertAlmostEqual(result[layer]["coverage_pct"], coverage_pct, places=2)
                    self.assertFalse(result[layer]["coverage_complete"])

    def test_invalid_polygons_are_rejected_with_reason(self):
        ring = self.features["P001"]["geometry"]["coordinates"][0]
        cases = (
            ([], "kosong"),
            ([ring[:-1]], "tertutup"),
            ([[ring[index] for index in (0, 2, 1, 3, 0)]], "Self-intersection"),
            ([[position[::-1] for position in ring]], "bujur lalu lintang"),
        )
        for coordinates, reason in cases:
            with self.subTest(reason=reason):
                feature = deepcopy(self.features["P001"])
                feature["geometry"]["coordinates"] = coordinates
                with self.assertRaisesRegex(ValueError, f"P001.*{reason}"):
                    check_synthetic_plots([feature], FOREST, LOSS)

    def test_duplicate_plot_code_is_rejected(self):
        feature = self.features["P001"]
        with self.assertRaisesRegex(ValueError, "Kode kebun duplikat: P001"):
            check_synthetic_plots([feature, deepcopy(feature)], FOREST, LOSS)

    def test_swapped_layers_are_rejected_outside_signal_plots(self):
        with self.assertRaisesRegex(ValueError, "layer tertukar"):
            check_synthetic_plots([self.features["P094"]], LOSS, FOREST)

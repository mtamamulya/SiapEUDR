"""B02 domain, B01 and A02 on synthetic files. Does not exercise MongoDB."""
from collections import Counter
import json
from pathlib import Path
import unittest

from agent.a02.checks import summarize
from domain.stock_import import InvalidImport, prepare_stock_import


DATA = Path(__file__).resolve().parents[1] / "data"


def prepare(stock=None, geo=None):
    return prepare_stock_import(
        (DATA / "stok-demo.csv").read_bytes() if stock is None else stock,
        (DATA / "kebun-demo.geojson").read_bytes() if geo is None else geo,
        (DATA / "riwayat-panen.csv").read_bytes(),
        DATA / "simulasi-tutupan-2020.tif", DATA / "simulasi-tahun-hilang.tif",
    )


class ImportGayo(unittest.TestCase):
    def test_b02_to_b01_and_a02(self):
        batch = prepare()
        self.assertEqual(len(batch["lots"]), 100)
        self.assertEqual(len(batch["plots"]), 100)
        self.assertEqual(Counter(x["status"] for x in batch["checks"]),
                         {"CLEAR": 95, "REVIEW": 4, "UNKNOWN": 1})
        self.assertTrue(all(x["synthetic"] for x in batch["checks"]))
        self.assertTrue(batch["history"])
        lots = [dict(row, lot_id=row["lot_code"], plot_id=row["plot_code"],
                     reserved=bool(row["reserved_ref"])) for row in batch["lots"]]
        docs = {lot["lot_id"]: lot["evidence_state"] for lot in lots}
        geo = {g["plot_code"]: g for g in batch["checks"]}
        draft = dict(target_kg=10_000, commodity="ARABIKA", grade="A")
        self.assertEqual(summarize(lots, docs, geo, draft),
                         dict(ready_kg=8500, missing_kg=1800, reserved_kg=2000, held_kg=1700,
                              other_kg=0, shortage_kg=1500))

    def test_hold_from_either_source(self):
        for marker in ({"held": True}, {"risk_flag": "REVIEW"}):
            lot = dict(lot_id="LOT", plot_id="P", reserved=False, commodity="ARABIKA",
                       grade="A", kg=100, **marker)
            counts = summarize([lot], {"LOT": "COMPLETE"}, {"P": {"status": "CLEAR"}},
                               dict(target_kg=100, commodity="ARABIKA", grade="A"))
            self.assertEqual(counts["held_kg"], 100)
            self.assertEqual(counts["ready_kg"], 0)

    def test_ambiguous_geometry_is_rejected_before_import(self):
        collection = json.loads((DATA / "kebun-demo.geojson").read_bytes())
        collection["features"][0]["properties"]["plot_code"] += " "
        with self.assertRaises(InvalidImport) as error:
            prepare(geo=json.dumps(collection).encode())
        self.assertEqual(error.exception.errors[0]["line"], 1)

    def test_unlabelled_plot_cannot_enter_demo_screening(self):
        collection = json.loads((DATA / "kebun-demo.geojson").read_bytes())
        del collection["features"][0]["properties"]["synthetic"]
        with self.assertRaises(InvalidImport) as error:
            prepare(geo=json.dumps(collection).encode())
        self.assertIn("synthetic=true", str(error.exception.errors[0]))

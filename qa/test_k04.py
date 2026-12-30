"""Uji lokal K04 dengan alokasi sintetis dari rencana K03."""

import csv
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
import unittest
from unittest.mock import patch

from pypdf import PdfReader
from shapely.geometry import shape

from export import build_package, files_for_download
from export.document import Document
from qa.demo_k04 import DATA, QA, demo_inputs, read


def pdf_pages(package):
    pdf = PdfReader(BytesIO(package["files"]["ringkasan.pdf"]))
    return [page.extract_text() for page in pdf.pages]


def published(preview):
    """Status contoh dari backend hanya untuk menguji pemeriksaan sebelum unduh."""
    package = dict(preview, status="PUBLISHED")
    manifest = package["manifest"]
    keys = ("order_code", "order_version", "allocation_code", "allocation_version", "revision")
    version = {k: manifest[k] for k in keys}
    g3 = dict(version, gate="G3", role="MANAGER", status="APPLIED", files=deepcopy(manifest["files"]))
    current = dict(version, active=True, checks_current=True)
    return package, g3, current


class K04Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.example = build_package(*demo_inputs())

    def setUp(self):
        self.a, self.plots, self.audit = demo_inputs()

    def make(self):
        return build_package(self.a, self.plots, self.audit)

    def test_all_k03_plans_and_recovered_weight(self):
        result = read(QA / "hasil-k03.json")
        with (DATA / "stok-demo.csv").open(encoding="utf-8-sig", newline="") as f:
            stock = {r["lot_code"]: r for r in csv.DictReader(f)}
        missing = {k for k, r in stock.items() if r["evidence_state"] == "MISSING"}
        self.assertEqual(sum(int(stock[k]["kg"]) for k in missing), 1800)
        checked = []
        for day in (4, 5):
            for plan in result["snapshots"][f"day_{day}"]["plans"]:
                with self.subTest(deadline=day, strategies=plan["strategies"]):
                    pkg = build_package(*demo_inputs(day, plan["strategies"][0]))
                    features = json.loads(pkg["files"]["kebun.geojson"])["features"]
                    self.assertEqual(sum(f["properties"]["kg"] for f in features), 10000)
                    self.assertEqual(len({f["id"] for f in features}), len(features))
                    self.assertTrue(all(shape(f["geometry"]).exterior.is_ccw for f in features))
                    ids = [k for f in features for k in f["properties"]["lot_codes"]]
                    self.assertCountEqual(ids, plan["lot_ids"])
                    m = pkg["manifest"]
                    self.assertEqual((m["ready_on"], m["farmer_count"], m["target_kg"]),
                                     (plan["ready_on"], plan["farmer_count"], plan["kg"]))
                    for strategy in plan["strategies"]:
                        checked.append((day, strategy))
                        ref = next(r for r in result["matched"] if
                                   (r["deadline_day"], r["strategy"]) == (day, strategy))
                        recovered = missing.intersection(ids)
                        self.assertEqual(sum(int(stock[k]["kg"]) for k in recovered),
                                         ref["recovered_kg_in_plan"])
                        self.assertEqual(len({stock[k]["farmer_code"] for k in recovered}),
                                         ref["recovered_farmers_in_plan"])
        self.assertCountEqual(checked, [(d, s) for d in (4, 5) for s in ("FAST", "BALANCED", "INCLUSIVE")])

    def test_example_cover_pages_and_checksums(self):
        pkg = self.example
        self.assertEqual(pkg["status"], "PREVIEW")
        self.assertEqual(set(pkg["files"]), {"ringkasan.pdf", "kebun.geojson"})
        pages = pdf_pages(pkg)
        self.assertEqual(len(pages), 5)
        self.assertTrue(all("DATA SIMULASI" in page for page in pages))
        self.assertIn("10.000 kg", pages[0])
        self.assertIn("02 Jan 2027", pages[0])
        self.assertIn("Alokasi disetujui", pages[-1])
        table = "".join(pages[1:-1]).splitlines()
        self.assertEqual([k for k in table if k.startswith("L0")],
                         [f"L{i:03}" for i in range(1, 91) if i != 87])
        for name, data in pkg["files"].items():
            info = pkg["manifest"]["files"][name]
            self.assertEqual(info, dict(bytes=len(data), sha256=sha256(data).hexdigest(), revision=1))

    def test_private_fields_and_foreign_events_never_exported(self):
        self.a["items"][0].update(phone="0812345", document_url="secret", price_idr_kg=999999)
        self.plots["features"][0]["properties"]["address"] = "secret"
        self.audit[-1].update(reason="secret", manager_name="secret")
        self.audit.extend([dict(self.audit[0], order_id="foreign"), dict(self.audit[0], action="DEBUG")])
        self.assertEqual(self.make(), self.example)
        data = json.dumps(self.example["manifest"]) + self.example["files"]["kebun.geojson"].decode()
        data += "\n".join(pdf_pages(self.example))
        for forbidden in ("budget_idr", "price_idr", "850000000", "85000", "deed_ha", "sim-alloc",
                          "sim-g2", "secret", "0812345", "999999", "900000000"):
            self.assertNotIn(forbidden, data)

    def test_t07_many_lots_one_plot(self):
        first, second = self.a["items"][:2]
        for key in ("plot_code", "plot_id", "farmer_code", "farmer_id"):
            second[key] = first[key]
        pkg = self.make()
        geo = json.loads(pkg["files"]["kebun.geojson"])
        self.assertEqual((len(geo["features"]), pkg["manifest"]["farmer_count"]), (88, 88))
        props = geo["features"][0]["properties"]
        self.assertEqual((props["lot_codes"], props["kg"]), (["L001", "L002"], 200))
        second["farmer_code"] = "F002"
        with self.assertRaises(ValueError):
            self.make()

    def test_t12_retry_same_bytes_even_when_reordered(self):
        self.a["items"].reverse()
        self.plots["features"].reverse()
        self.audit.reverse()
        self.assertEqual(self.make(), self.example)
        args = published(self.example)
        self.assertEqual(files_for_download(*args), self.example["files"])
        self.assertEqual(files_for_download(*args), self.example["files"])

    def test_missing_stale_or_rejected_g2(self):
        g2 = self.audit[-1]
        for event in (dict(g2, role="FIELD"), dict(g2, order_version=2),
                      dict(g2, allocation_version=2), dict(g2, approval_id="wrong"),
                      dict(g2, action="G2_REJECTED"), dict(g2, at="2026-12-29T10:00")):
            with self.subTest(event=event), self.assertRaises(ValueError):
                build_package(self.a, self.plots, self.audit[:-1]+[event])
        for history in ([], self.audit[:-1], self.audit+[g2],
                        self.audit+[dict(g2, action="ALLOCATION_RELEASED")],
                        self.audit+[dict(self.audit[4], at="2026-12-30T10:00+07:00")]):
            with self.assertRaises(ValueError):
                build_package(self.a, self.plots, history)
        for changes in (dict(status="DRAFT"), dict(released_at="2026-12-29"), dict(simulation=False),
                        dict(target_kg=9999), dict(buyer_alias="0812345")):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                build_package(dict(self.a, **changes), self.plots, self.audit)

    def test_lot_changed_held_incomplete_wrong_or_duplicated(self):
        first = self.a["items"][0].copy()
        for key, value in (("kg", True), ("kg", -1), ("kg", 101), ("eligible", False),
                           ("hold_reason", "REVIEW"), ("geo_status", "UNKNOWN"), ("risk_flag", "REVIEW"),
                           ("evidence_state", "MISSING"), ("current_version", 2), ("grade", "B"),
                           ("ready_on", "2027-01-03"), ("harvest_date", "2027-02-01"),
                           ("reserved_ref", "LEGACY"), ("active_allocation_id", "other"),
                           ("lot_code", "L002"), ("lot_id", "L002")):
            self.a["items"][0] = {**first, key: value}
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.make()

    def test_missing_or_duplicate_geometry(self):
        first = self.plots["features"].pop(0)
        with self.assertRaises(ValueError):
            self.make()
        self.plots["features"].extend([first, first])
        with self.assertRaises(ValueError):
            self.make()

    def test_invalid_geometry(self):
        f = self.plots["features"][0]
        for ring in ([], [[0,0],[1,0],[1,1],[0,1]], [[0,0],[1,1],[1,0],[0,1],[0,0]],
                     [[0,0],[181,0],[1,1],[0,0]], [[0,0],[0,95],[1,1],[0,0]],
                     [[0,0],[0,"a"],[1,1],[0,0]], [[0,0],[0,float("nan")],[1,1],[0,0]]):
            f["geometry"]["coordinates"] = [ring]
            with self.subTest(ring=ring), self.assertRaises(ValueError):
                self.make()

    def test_partial_failure_returns_no_preview(self):
        with patch.object(Document, "render", side_effect=OSError("PDF")):
            with self.assertRaises(OSError):
                self.make()
        with patch("export.package._json", side_effect=OSError("GeoJSON")):
            with self.assertRaises(OSError):
                self.make()

    def test_mismatching_documents_block_package(self):
        bad = json.loads(self.example["files"]["kebun.geojson"])
        bad["features"][0]["properties"]["kg"] += 1
        with patch("export.package._json", return_value=json.dumps(bad).encode()):
            with self.assertRaisesRegex(ValueError, "Berat per kebun"):
                self.make()
        self.a["items"][0]["harvest_date"] = "2026-12-15"
        with patch.object(Document, "render", return_value=self.example["files"]["ringkasan.pdf"]):
            with self.assertRaisesRegex(ValueError, "Rincian PDF"):
                self.make()

    def test_t09_t20_g3_denied_preview_stale_checks_or_changed_file(self):
        pkg, g3, current = published(deepcopy(self.example))
        for approval in (None, {}, dict(g3, status="REJECTED"), dict(g3, role="FIELD"),
                         dict(g3, revision=2), dict(g3, gate="G2"), dict(g3, files={})):
            with self.assertRaises(PermissionError):
                files_for_download(pkg, approval, current)
        for changes in (dict(active=False), dict(checks_current=False), dict(order_version=2),
                        dict(allocation_version=2), dict(revision=2), dict(revision=True)):
            with self.assertRaises(PermissionError):
                files_for_download(pkg, g3, dict(current, **changes))
        with self.assertRaises(PermissionError):
            files_for_download(self.example, g3, current)
        pkg["files"]["kebun.geojson"] += b" "
        with self.assertRaises(PermissionError):
            files_for_download(pkg, g3, current)

    def test_one_lot_audit_continuation(self):
        self.a["items"] = self.a["items"][:1]
        self.a["target_kg"] = self.a["items"][0]["kg"]
        self.audit[3:3] = [self.audit[3]] * 4
        pages = pdf_pages(self.make())
        self.assertEqual(len(pages), 4)
        self.assertIn("Alokasi disetujui", pages[-1])


if __name__ == "__main__":
    unittest.main()

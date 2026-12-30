"""Uji perubahan tenggat, prioritas bukti, dan perbandingan metode A–C."""

from copy import deepcopy
from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from pypdf import PdfReader

from export import build_package
from planner import check_plan, plan_lots, prioritize_evidence
from qa.dampak_k05 import METHODS, SCENARIOS, report_scenario, summarize
from qa.demo_k03 import accept, snapshot
from qa.demo_k04 import QA, demo_inputs, read
from qa.demo_revisi import run
from qa.test_k05 import sessions


class RevisionTests(unittest.TestCase):
    def setUp(self):
        self.order, self.raw = snapshot()
        self.order.update(order_version=1, snapshot_id="s1")

    def test_recovery_does_not_add_stock(self):
        old = deepcopy(self.raw)
        tasks = prioritize_evidence(self.order, self.raw)
        self.assertEqual([t["potential_kg"] for t in tasks], [400,400,400,300,200,100])
        self.assertEqual(old,self.raw)
        self.assertEqual(plan_lots(self.order,self.raw)["available_kg"],8500)
        self.raw[84]["evidence_due_on"]="2026-12-30"
        self.raw[85]["farmer_id"]="F085"
        self.raw[86]["physically_separate"]=False
        self.raw[87]["reserved_ref"]="other"
        self.raw[88]["geo_status"]="UNKNOWN"
        self.raw[89]["current_version"]=2
        tasks=prioritize_evidence(self.order,self.raw)
        self.assertEqual(len(tasks),1)
        self.assertEqual(tasks[0]["potential_kg"],300)
        self.assertEqual(tasks[0]["lot_ids"],["L085","L086"])

    def test_urgency_precedes_volume(self):
        self.raw[84]["evidence_due_on"]="2026-12-30"
        self.assertEqual(prioritize_evidence(self.order,self.raw)[0]["farmer_id"],"F085")

    def test_stale_stock_and_approvals(self):
        full=accept(self.raw,{r["lot_id"] for r in self.raw})
        proposal=plan_lots(self.order,full)
        for changes in ({"snapshot_id":"s2"},{"order_version":2},{"due_on":"2027-01-01"}):
            with self.subTest(changes=changes), self.assertRaisesRegex(ValueError,"STALE_PLAN"):
                check_plan(dict(self.order,**changes),full,proposal,"INCLUSIVE")
        for changes in ({"lot_version":2},{"active_allocation_id":"AL-OTHER"},
                        {"physically_separate":False},{"reserved_ref":"OLD"}):
            with self.subTest(changes=changes), self.assertRaisesRegex(ValueError,"STALE_PLAN"):
                check_plan(self.order,[dict(full[0],**changes),*full[1:]],proposal,"INCLUSIVE")

    def test_replacement_requires_separation(self):
        order=dict(self.order,replacement=True)
        full=accept(self.raw,{r["lot_id"] for r in self.raw})
        for row in full:
            row.pop("physically_separate")
        self.assertEqual(plan_lots(order,full)["available_kg"],0)
        a,plots,audit=demo_inputs()
        a["replacement"]=True
        a["items"][0].pop("physically_separate",None)
        with self.assertRaisesRegex(ValueError,"Pemisahan fisik"):
            build_package(a,plots,audit)

    def test_pdf_and_geojson_for_second_revision(self):
        report,package=run()
        self.assertEqual((report["lot_keluar"],report["lot_masuk"]),(["L079","L081"],["L087"]))
        self.assertEqual((report["selisih_biaya_idr"],report["selisih_petani"]),(-3000000,-1))
        self.assertEqual(report["kg_pulih_teralokasi"],1800)
        geo=json.loads(package["files"]["kebun.geojson"])
        self.assertEqual(geo["metadata"]["order_version"],2)
        self.assertEqual(len(geo["features"]),88)
        self.assertEqual(sum(f["properties"]["kg"] for f in geo["features"]),10000)
        pdf=PdfReader(BytesIO(package["files"]["ringkasan.pdf"]))
        text=" ".join(page.extract_text() for page in pdf.pages)
        for s in ("Pesanan v2","Tenggat diperbarui","Lokasi perlu dikonfirmasi","L087"):
            self.assertIn(s,text)
        for s in ("L079","L081","847000000","tempat jemur","seberang sungai"):
            self.assertNotIn(s,text)
        self.assertEqual(package,run()[1])


class ImpactTests(unittest.TestCase):
    def test_same_repair_rights_and_no_agent_gain(self):
        records=sessions()
        for row in records:
            row.update(lot_dipulihkan=records[2]["lot_dipulihkan"],
                       lot_dialokasikan=records[2]["lot_dialokasikan"])
        result=summarize(records,"tetap")
        self.assertEqual(result["median"][METHODS[1]]["biaya_beli_idr"],850000000)
        self.assertEqual(result["median"][METHODS[1]]["kg_lolos"],10300)
        self.assertEqual(set(result["selisih_median_C_minus_B"].values()),{0})

    def test_day_four_and_partial(self):
        entries=sessions()
        with self.assertRaises(ValueError):
            summarize(entries,"revisi")
        with self.assertRaises(ValueError):
            summarize(entries,"parsial")
        plans=read(QA/"hasil-k03.json")["snapshots"]["day_4"]["plans"]
        ids=next(p["lot_ids"] for p in plans if "INCLUSIVE" in p["strategies"])
        for record in entries:
            if record["metode"]==METHODS[2]:
                record["lot_dialokasikan"]=" ".join(ids)
        revised=summarize(entries,"revisi")
        self.assertEqual(revised["median"][METHODS[2]]["kg_layak_tenggat"],10150)
        self.assertEqual(revised["tepat_waktu_dari_3"][METHODS[2]],3)
        self.assertIsNone(revised["selisih_median_C_minus_B"]["biaya_beli_idr"])
        for record in entries:
            record.update(lot_dipulihkan="L085 L086 L087 L088",lot_dialokasikan="-")
        partial=summarize(entries,"parsial")
        self.assertEqual(partial["median"][METHODS[1]]["kg_lolos"],9500)
        self.assertEqual(partial["tepat_waktu_dari_3"][METHODS[2]],0)

    def test_session_files_are_separate_and_preserved(self):
        with TemporaryDirectory() as folder:
            root=Path(folder)
            old=root/"sesi-dampak.csv"
            old.write_text("sesi lama",encoding="utf-8")
            for scenario in SCENARIOS:
                result=report_scenario(root,scenario)
                self.assertIsNone(result["selisih_median_C_minus_B"])
                self.assertEqual(result["sesi_lengkap"],0)
            self.assertEqual(len(list(root.glob("sesi-dampak-*.csv"))),3)
            self.assertEqual(old.read_text(encoding="utf-8"),"sesi lama")

    def test_mixed_participants_or_invalid_intervention_count(self):
        for change in ({"penguji":"lain"},{"intervensi":"-1"},{"intervensi":"0.5"}):
            records=sessions()
            records[0].update(change)
            with self.assertRaises(ValueError):
                summarize(records)

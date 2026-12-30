import importlib.util
import json
import unittest
from copy import deepcopy
from unittest.mock import patch
from langgraph.types import Command
from .__main__ import fixture
from .flow import build
from .service import DemoOrder,answer
from .package import inputs

K04=all(importlib.util.find_spec(x) for x in ("shapely","reportlab","pypdf"))
MANAGER="MANAGER"


def fake_package(s):
    a,_,_=inputs(s)
    manifest={k:a[k] for k in ("order_code","order_version","allocation_code","allocation_version","revision")}
    manifest["files"]={}
    return dict(status="PREVIEW",manifest=manifest,files={})


class A04(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.session=fixture()

    def setUp(self):
        self.s=DemoOrder(self.session)

    def full(self):
        self.s.review_evidence(self.s.candidates,MANAGER)

    def decide(self,choice):
        self.s.decide(answer(self.s.pending,choice),MANAGER)

    def reserve(self):
        self.full()
        self.decide("REQUEST_RESERVE")
        self.decide("APPROVE")

    def test_duration_in_milliseconds(self):
        with patch(f"{__package__}.service.perf_counter",return_value=10.448):
            self.s.event("preview_package","OK","uji",10.0)
        self.assertEqual(self.s.events[-1]["duration_ms"],448)

    def test_revisions_are_unique(self):
        self.full()
        first=self.s.pending.copy()
        self.decide("REJECT")
        self.assertEqual([first["revision"],self.s.pending["revision"]],[1,2])
        self.decide("APPROVE")
        with patch(f"{__package__}.package.create_preview",fake_package):
            self.s.preview_package(self.s.allocation["id"])
        self.assertEqual(self.s.pending["revision"],3)

    def test_t04_four_proofs(self):
        s=self.s
        self.assertEqual(s.result["available_kg"],8500)
        s.review_evidence(["L085","L086","L087","L088"],MANAGER)
        self.assertEqual((s.result["available_kg"],s.result["shortfall_kg"]),(9500,500))
        self.assertIsNone(s.pending)
        self.assertIsNone(s.allocation)
        s.review_evidence(["L089","L090"],MANAGER)
        self.assertEqual(s.result["available_kg"],10300)
        self.assertEqual(len(s.result["plans"]),3)

    def test_t06_revision(self):
        s=self.s
        self.full()
        stale=answer(s.pending,"APPROVE")
        self.assertEqual((s.selected["farmer_count"],s.selected["cost_idr"]),(89,850000000))
        self.decide("REQUEST_RESERVE")
        self.assertEqual(s.order["due_on"],"2027-01-02")
        self.assertIsNone(s.allocation)
        self.decide("APPROVE")
        self.assertEqual(s.order["due_on"],"2027-01-01")
        self.assertEqual(s.result["available_kg"],10150)
        self.assertEqual((s.selected["kg"],s.selected["farmer_count"],s.selected["cost_idr"]),(10000,88,847000000))
        self.assertEqual(s.delta,dict(lot_keluar=["L079","L081"],lot_masuk=["L087"],
                                    selisih_petani=-1,selisih_biaya_idr=-3000000))
        with self.assertRaises(ValueError):
            s.decide(stale,MANAGER)
        with self.assertRaises(ValueError):
            self.decide("REQUEST_RESERVE")

    def test_reject_date(self):
        self.full()
        self.decide("REQUEST_RESERVE")
        self.decide("REJECT")
        self.assertEqual(self.s.stage,"WAIT_G2")
        self.assertEqual(self.s.order["order_version"],1)

    def test_excluded_sets(self):
        self.full()
        old=self.s.selected["lot_ids"]
        self.decide("REJECT")
        self.assertIn(old,self.s.excluded_sets)
        self.assertFalse(any(set(old)==set(p["lot_ids"]) for p in self.s.result["plans"]))
        self.assertIsNone(self.s.allocation)

    def test_no_options(self):
        self.full()
        with patch(f"{__package__}.service.plan_lots",return_value=dict(plans=[],shortfall_kg=0,
                   solver_status="INFEASIBLE",available_kg=10300)):
            self.decide("REJECT")
        self.assertEqual(self.s.stage,"BLOCKED")
        self.assertIsNone(self.s.pending)

    def test_wrong_role_or_evidence(self):
        with self.assertRaises(PermissionError):
            self.s.review_evidence(["L085"],"FIELD")
        with self.assertRaises(ValueError):
            self.s.review_evidence(["L091"],MANAGER)
        self.full()
        with self.assertRaises(PermissionError):
            self.s.decide(answer(self.s.pending,"APPROVE"),"AI")

    def test_stale_stock(self):
        self.full()
        sid,lots=self.s.reader(self.s.source)
        lots[0]["reserved_ref"]="changed"
        self.s.reader=lambda _: (sid,lots)
        with self.assertRaises(ValueError):
            self.decide("APPROVE")
        self.assertIsNone(self.s.allocation)

    def test_g2_idempotent(self):
        self.reserve()
        body=answer(self.s.pending,"APPROVE")
        self.s.decide(body,MANAGER)
        original=deepcopy(self.s.allocation)
        self.s.decide(body,MANAGER)
        self.assertEqual(self.s.allocation,original)
        self.assertEqual(len(self.s.allocation["plan"]["lot_ids"]),88)
        with self.assertRaises(ValueError):
            self.s._recalculate()

    def test_before_g2(self):
        with self.assertRaises(PermissionError):
            self.s.preview_package("invalid")
        with self.assertRaises(PermissionError):
            self.s.download(MANAGER)

    @patch(f"{__package__}.package.create_preview",fake_package)
    def test_graph_separate_approval(self):
        self.full()
        g=build(self.s,MANAGER)
        cfg={"configurable":{"thread_id":self.s.oid}}
        state=g.invoke({"order_id":self.s.oid},cfg)
        for gate,cmd in [("G2","REQUEST_RESERVE"),("CONFIRM_DATE","APPROVE"),("G2","APPROVE"),("G3","REJECT")]:
            p=state["__interrupt__"][0].value
            self.assertEqual(p["gate"],gate)
            with self.assertRaises(PermissionError):
                self.s.download(MANAGER)
            state=g.invoke(Command(resume=answer(p,cmd)),cfg)
        self.assertEqual(state["stage"],"PRIVATE")
        with self.assertRaises(PermissionError):
            self.s.download(MANAGER)

    @patch(f"{__package__}.package.create_preview",fake_package)
    @patch(f"{__package__}.package.files_for_download",return_value={})
    def test_g3_mock(self,verify):
        self.reserve()
        self.decide("APPROVE")
        self.s.preview_package(self.s.allocation["id"])
        body=answer(self.s.pending,"APPROVE")
        with self.assertRaises(PermissionError):
            self.s.decide(body,"FIELD")
        self.s.decide(body,MANAGER)
        self.s.decide(body,MANAGER)
        self.assertEqual(verify.call_count,1)
        self.assertEqual(self.s.stage,"PUBLISHED")
        with self.assertRaises(PermissionError):
            self.s.download("FIELD")
        self.s.download(MANAGER)
        self.assertEqual(verify.call_count,2)

    def test_k04_inputs(self):
        self.reserve()
        self.decide("APPROVE")
        a,plots,audit=inputs(self.s)
        self.assertEqual(sum(i["kg"] for i in a["items"]),10000)
        self.assertEqual(audit[-1]["action"],"G2_APPROVED")
        self.assertEqual(audit[-1]["allocation_id"],a["allocation_id"])
        self.assertEqual(plots["type"],"FeatureCollection")

    @unittest.skipUnless(K04,"Dependensi ekspor belum terpasang")
    def test_real_download(self):
        self.reserve()
        self.decide("APPROVE")
        s=self.s
        s.preview_package(s.allocation["id"])
        self.assertEqual(s.manifest["farmer_count"],88)
        self.assertEqual(s.manifest["target_kg"],10000)
        self.decide("APPROVE")
        files=s.download(MANAGER)
        self.assertTrue(files["ringkasan.pdf"].startswith(b"%PDF"))
        self.assertEqual(len(json.loads(files["kebun.geojson"])["features"]),88)
        s.package["files"]["ringkasan.pdf"]+=b"x"
        with self.assertRaises(PermissionError):
            s.download(MANAGER)

    @unittest.skipUnless(K04,"Dependensi ekspor belum terpasang")
    def test_real_tamper_before_g3(self):
        self.reserve()
        self.decide("APPROVE")
        self.s.preview_package(self.s.allocation["id"])
        self.s.package["files"]["kebun.geojson"]+=b"x"
        with self.assertRaises(PermissionError):
            self.decide("APPROVE")
        self.assertEqual(self.s.stage,"WAIT_G3")


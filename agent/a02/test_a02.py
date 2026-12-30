import unittest
import importlib.util
import io
import json
from unittest.mock import patch
from .draft import SAMPLE,DEMO,normalize,extract
from .flow import build,prepare,decide
from .checks import DemoTools,run_check

NAMES=["get_inventory","check_documents","check_forest_overlap"]
START=dict(order_id="demo",version=1,text=DEMO)
YES=dict(order_id="demo",version=1,decision="CONFIRM")


class Checks(unittest.TestCase):
    def setUp(self):
        self.s=dict(**START,**prepare(SAMPLE),events=[])
        self.tools=DemoTools()

    def test_tons(self):
        for v,kg in [("10 ton",10000),("10.000 kg",10000),("1,5 ton",1500)]:
            draft,missing=normalize(dict(SAMPLE,quantity=v))
            self.assertFalse(missing)
            self.assertEqual((draft["target_kg"],draft["budget_idr"]),(kg,900000000))

    def test_missing(self):
        for k in SAMPLE:
            self.assertIn(k,prepare(dict(SAMPLE,**{k:""}))["missing"])

    def test_invalid(self):
        for k,v in [("quantity","10"),("quantity","0 kg"),("priority","?"),
                    ("due_on","2026-01-01"),("budget","900"),("grade","unknown")]:
            self.assertIn(k,prepare(dict(SAMPLE,**{k:v}))["missing"])

    def test_no_calls(self):
        for role,answer in [("FIELD",YES),("MANAGER",dict(YES,decision="REJECT")),
                            ("MANAGER",dict(YES,version=2)),("MANAGER",dict(YES,order_id="other"))]:
            s={**self.s,**decide(self.s,answer,role)}
            with self.assertRaises(PermissionError):
                run_check(s,self.tools,NAMES[0])
        self.assertEqual(self.tools.calls,[])

    def test_reconfirm(self):
        change=dict(YES,decision="EDIT",patch={"quantity":"8 ton"})
        self.s.update(decide(self.s,change,"MANAGER"))
        self.assertEqual(self.s["stage"],"WAIT_CONFIRM")
        self.assertEqual(decide(self.s,YES,"MANAGER")["stage"],"BLOCKED")

    def test_inventory(self):
        self.s.update(decide(self.s,YES,"MANAGER"))
        for name in NAMES:
            self.s.update(run_check(self.s,self.tools,name))
        self.assertEqual(self.tools.calls,NAMES)
        self.assertEqual(self.s["totals"],dict(ready_kg=8500,missing_kg=1800,held_kg=1700,
                                               other_kg=0,reserved_kg=2000,shortage_kg=1500))
        self.assertEqual(self.s["stage"],"WAITING_DATA")
        self.assertEqual([e["seq"] for e in self.s["events"]],[1,2,3])

    def test_stale(self):
        self.s.update(decide(self.s,YES,"MANAGER"))
        self.s.update(run_check(self.s,self.tools,NAMES[0]))
        self.s["snapshot_id"]="expired"
        self.assertEqual(run_check(self.s,self.tools,NAMES[1])["stage"],"BLOCKED")

    @patch("urllib.request.urlopen")
    def test_gemini_mock(self,api):
        data=json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(SAMPLE)}]}}]})
        api.return_value=io.BytesIO(data.encode())
        self.assertEqual(extract(DEMO,"dummy","gemini-test"),SAMPLE)
        api.return_value=io.BytesIO(data.encode())
        self.assertIn("budget",prepare(extract("10 ton","dummy","gemini-test"))["missing"])


@unittest.skipUnless(importlib.util.find_spec("langgraph"),"LangGraph belum terpasang")
class Integration(unittest.TestCase):
    def start(self,values,role="MANAGER"):
        self.tools=DemoTools()
        self.graph=build(lambda text:values,self.tools,role)
        self.cfg={"configurable":{"thread_id":"isolated"}}
        result=self.graph.invoke(START,self.cfg)
        self.assertIn("__interrupt__",result)
        self.assertEqual(self.tools.calls,[])
        return result

    def resume(self,response):
        from langgraph.types import Command
        return self.graph.invoke(Command(resume=response),self.cfg)

    def test_confirm(self):
        self.start(SAMPLE)
        self.assertEqual(self.resume(YES)["totals"]["ready_kg"],8500)
        self.assertEqual(self.tools.calls,NAMES)

    def test_clarify(self):
        first=self.start(dict(SAMPLE,budget=""))
        self.assertEqual(first["missing"],["budget"])
        second=self.resume(dict(YES,decision="EDIT",patch={"budget":"Rp900 juta"}))
        self.assertIn("__interrupt__",second)
        self.assertEqual(self.tools.calls,[])
        self.assertEqual(self.resume(dict(YES,version=2))["stage"],"WAITING_DATA")

    def test_field(self):
        self.start(SAMPLE,"FIELD")
        self.assertEqual(self.resume(YES)["stage"],"BLOCKED")
        self.assertEqual(self.tools.calls,[])

    def test_reject(self):
        self.start(SAMPLE)
        self.assertEqual(self.resume(dict(YES,decision="REJECT"))["stage"],"BLOCKED")
        self.assertEqual(self.tools.calls,[])


import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from langgraph.types import Command
from agent.a02.flow import build as order_graph
from agent.a02.draft import SAMPLE,DEMO
from agent.a02.checks import DemoTools
from .flow import build
from .service import DemoService,decision,read_demo


class G1(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/"sessions.sqlite3"
        self.db=DemoService(self.path)
        self.id="demo"
        self.cfg={"configurable":{"thread_id":self.id}}
        graph=order_graph(lambda _:dict(SAMPLE),DemoTools(),"MANAGER")
        graph.invoke(dict(order_id=self.id,version=1,text=DEMO),self.cfg)
        self.source=graph.invoke(Command(resume=dict(order_id=self.id,version=1,decision="CONFIRM")),self.cfg)
        self.s=self.db.begin(self.source)
        self.p=self.s["pending"]

    def actions(self):
        db=sqlite3.connect(self.path)
        try:
            return db.execute("SELECT COUNT(*) FROM actions").fetchone()[0]
        finally:
            db.close()

    def reject(self):
        return self.db.decide(self.id,decision(self.p,"REJECT","Gunakan petugas"),"MANAGER")

    def test_pause_before_action(self):
        state=build(self.db,"MANAGER").invoke({"order_id":self.id},self.cfg)
        self.assertEqual(state["__interrupt__"][0].value,self.p)
        self.assertEqual(self.actions(),0)
        self.assertEqual(self.db.begin(self.source),self.s)

    def test_T03(self):
        g=build(self.db,"MANAGER")
        g.invoke({"order_id":self.id},self.cfg)
        result=g.invoke(Command(resume=decision(self.p,"REJECT","Petugas saja")),self.cfg)
        new=result["__interrupt__"][0].value
        self.assertEqual((new["mode"],new["revision"]),("FIELD",2))
        self.assertNotEqual(self.p["subject_id"],new["subject_id"])
        self.assertEqual(self.actions(),0)
        request=decision(new,"APPROVE")
        finished=g.invoke(Command(resume=request),self.cfg)["session"]
        self.assertEqual(self.db.decide(self.id,request,"MANAGER"),finished)
        self.assertEqual(self.actions(),1)
        self.assertEqual(finished["stage"],"WAITING_REPLIES")
        self.assertEqual(finished["action"]["type"],"FIELD_TASK")
        self.assertEqual(len(finished["action"]["items"]),6)
        self.assertEqual(finished["shortage_kg"],1500)
        self.assertNotIn("SIMULATED_CONTACT_BATCH",[e["tool"] for e in finished["events"]])

    def test_priority(self):
        self.assertEqual(self.p["item_ids"],["F088","F089","F090","F087","F086","F085"])
        self.assertEqual(self.p["potential_kg"],1800)

    def alternative(self,mutate):
        def reader(order):
            sid,lots=read_demo(order)
            mutate(lots)
            return sid,lots
        return DemoService(self.path.parent/"alt.sqlite3",reader).begin(self.source)

    def test_urgency_first(self):
        s=self.alternative(lambda lots:lots[84].update(evidence_due_on="2026-12-30"))
        self.assertEqual(s["pending"]["item_ids"][0],"F085")

    def test_unsafe_lots(self):
        def mutate(lots):
            lots[84]["physically_separate"]=False
            lots[85]["geo_status"]="UNKNOWN"
            lots[86]["geo_status"]="REVIEW"
            lots[87]["reserved_ref"]="reserved"
        self.assertEqual(self.alternative(mutate)["pending"]["item_ids"],["F089","F090"])

    def test_no_cases(self):
        s=self.alternative(lambda lots:lots.clear())
        self.assertIsNone(s["pending"])
        self.assertEqual(s["stage"],"BLOCKED")

    def test_rejected_approval_not_reusable(self):
        new=self.reject()
        self.assertEqual(self.reject(),new)
        with self.assertRaises(ValueError):
            self.db.decide(self.id,decision(self.p,"APPROVE"),"MANAGER")
        self.assertEqual(self.actions(),0)

    def test_reject_twice(self):
        s=self.reject()
        final=self.db.decide(self.id,decision(s["pending"],"REJECT"),"MANAGER")
        self.assertEqual(final["stage"],"BLOCKED")
        self.assertIsNone(final["pending"])
        self.assertEqual(self.actions(),0)

    def test_non_manager(self):
        for role in ("FIELD","AI",""):
            with self.assertRaises(PermissionError):
                self.db.decide(self.id,decision(self.p,"APPROVE"),role)
        self.assertEqual(self.actions(),0)

    def test_wrong_subject(self):
        for k,v in (("gate","G2"),("order_version",2),("revision",3),("subject_id","other"),("order_id","x")):
            with self.assertRaises(ValueError):
                self.db.decide(self.id,dict(decision(self.p,"APPROVE"),**{k:v}),"MANAGER")
        self.assertEqual(self.actions(),0)

    def test_stale(self):
        def reader(order):
            sid,lots=read_demo(order)
            lots[89]["reserved_ref"]="new"
            return sid,lots
        s=DemoService(self.path,reader).decide(self.id,decision(self.p,"APPROVE"),"MANAGER")
        self.assertEqual(s["stage"],"BLOCKED")
        self.assertEqual(self.actions(),0)

    def test_restore_before_and_after_approval(self):
        s=self.reject()
        new=DemoService(self.path)
        g=build(new,"MANAGER")
        result=g.invoke(dict(order_id=self.id),self.cfg)
        self.assertEqual(result["__interrupt__"][0].value,s["pending"])
        approved=g.invoke(Command(resume=decision(s["pending"],"APPROVE")),self.cfg)["session"]
        restored=build(DemoService(self.path),"MANAGER").invoke(dict(order_id=self.id),self.cfg)
        self.assertEqual(restored["session"],approved)
        self.assertNotIn("__interrupt__",restored)
        self.assertEqual(self.actions(),1)

    def test_concurrent(self):
        body=decision(self.reject()["pending"],"APPROVE")
        with ThreadPoolExecutor(2) as pool:
            result=list(pool.map(lambda _:self.db.decide(self.id,body,"MANAGER"),range(2)))
        self.assertEqual(result[0],result[1])
        self.assertEqual(self.actions(),1)

    def test_contact_simulated_only(self):
        result=self.db.decide(self.id,decision(self.p,"APPROVE"),"MANAGER")
        self.assertEqual(result["action"]["type"],"SIMULATED_CONTACT_BATCH")
        self.assertTrue(result["action"]["simulated"])

    def test_outage_does_not_consume_approval(self):
        def unavailable(order):
            raise TimeoutError
        req=decision(self.p,"APPROVE")
        with self.assertRaises(TimeoutError):
            DemoService(self.path,unavailable).decide(self.id,req,"MANAGER")
        self.assertEqual(self.db.get(self.id),self.s)
        self.assertEqual(self.actions(),0)

    def test_ready_order(self):
        with self.assertRaises(ValueError):
            self.db.begin(dict(self.source,stage="READY"))


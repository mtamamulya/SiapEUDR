from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from agent.a01 import cases
from agent.a03.service import read_demo
from agent.a04.service import answer
from .__main__ import setup,simulate,demo_step
from .recovery import Recovery


class T10(unittest.TestCase):
    direct=False

    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.path=self.root/"demo.sqlite3"
        self.oid="test"
        self.store=Recovery(self.path)
        setup(self.store,self.oid,direct=self.direct)

    def state(self):
        return self.store.status(self.oid)

    def restart(self):
        self.store=Recovery(self.path)
        return self.store.resume(self.oid,self.state()["run_id"])

    def apply(self,op,data):
        return self.store.apply(self.oid,op,data,"MANAGER")

    def test_recover_503(self):
        before=self.state()
        self.assertEqual(simulate(self.store,self.oid,"503"),(None,2))
        paused=self.state()
        self.assertEqual(paused["paused"],"HTTP_503")
        self.assertEqual(paused["attempts"],2)
        self.assertRaises(RuntimeError,simulate,self.store,self.oid,"OK")
        after=self.restart()
        self.assertNotEqual(before["run_id"],after["run_id"])
        for k in ("thread_id","task_id","snapshot_id","rejected"):
            self.assertEqual(before[k],after[k])
        self.assertEqual(simulate(self.store,self.oid,"OK"),("REQUEST_LOCATION",1))
        self.restart()
        self.assertEqual(simulate(self.store,self.oid,"OK"),("REQUEST_LOCATION",0))

    def test_rate_limit(self):
        self.assertEqual(simulate(self.store,self.oid,"429"),(None,2))
        self.assertEqual(self.state()["paused"],"HTTP_429")

    def test_timeout(self):
        self.assertEqual(simulate(self.store,self.oid,"TIMEOUT"),(None,2))
        self.assertEqual(self.state()["paused"],"TIMEOUT")

    def test_nonretryable(self):
        self.assertEqual(simulate(self.store,self.oid,"400"),(None,1))

    def test_limit(self):
        with self.store.transaction(self.oid) as (s,_):
            s["calls"]=7
        simulate(self.store,self.oid,"OK")
        self.assertEqual(self.state()["calls"],8)
        with self.assertRaises(RuntimeError):
            self.apply("evidence",["L085"])
        self.assertEqual(self.restart()["calls"],0)

    def test_version_change(self):
        def changed(order):
            sid,lots=read_demo(order)
            lots[0]["lot_version"]+=1
            return sid,lots
        other=Recovery(self.path,changed)
        with self.assertRaisesRegex(ValueError,"STALE_STATE"):
            other.resume(self.oid,self.state()["run_id"])

    def test_missing_task(self):
        with self.store.db.tx() as db:
            db.execute("DELETE FROM actions WHERE id=?",(self.oid,))
        with self.assertRaises(ValueError):
            self.state()

    def test_stale_run(self):
        s=self.state()
        self.restart()
        with self.assertRaises(ValueError):
            self.store.resume(self.oid,s["run_id"])

    def test_manager_only(self):
        with self.assertRaises(PermissionError):
            self.store.apply(self.oid,"evidence",["L085"],"FIELD")

    def test_snapshot_during_gate(self):
        first=self.apply("evidence",["L085","L086","L087","L088","L089","L090"])
        replacement=self.apply("decision",answer(first["pending"],"REJECT","Revisi lot"))
        reloaded=self.restart()
        self.assertEqual(reloaded["pending"],replacement["pending"])
        self.assertEqual(reloaded["rejected"][-1],"Revisi lot")
        self.assertNotEqual(first["pending"]["subject_id"],reloaded["pending"]["subject_id"])

    def test_concurrent_g2(self):
        state=self.apply("evidence",["L085","L086","L087","L088","L089","L090"])
        body=answer(state["pending"],"APPROVE")
        with ThreadPoolExecutor(2) as pool:
            results=list(pool.map(lambda _:self.apply("decision",body),range(2)))
        self.assertEqual(results[0]["allocation_id"],results[1]["allocation_id"])
        self.assertEqual(sum(e["tool"]=="G2" for e in self.store.trace(self.oid)),1)

    def test_trace(self):
        simulate(self.store,self.oid,"TIMEOUT")
        events=self.store.trace(self.oid)
        self.assertEqual([e["seq"] for e in events],list(range(1,len(events)+1)))
        self.assertEqual(self.store.trace(self.oid,len(events)-1),events[-1:])
        for e in events:
            self.assertEqual(set(e),{"seq","tool","result_code","duration_ms","summary","next_action"})
        self.assertNotIn("dummy",str(events))
        self.assertNotIn(cases()[0]["balasan"],str(events))

    def test_unknown_commit_after_crash(self):
        # Respons gagal dikonversi sebelum checkpoint bisa disimpan.
        with patch(f"{__package__}.recovery.encode",side_effect=OSError):
            with self.assertRaises(OSError):
                self.apply("evidence",["L085"])
        self.assertFalse(self.state()["completed"])
        self.apply("evidence",["L085"])

    def test_full_recovery_to_g3(self):
        oid="another"
        a,b,c=[demo_step(self.root,oid,x,direct=self.direct) for x in ("pause","recover","check")]
        self.assertEqual([a["tasks"],b["tasks"],c["tasks"]],[1,1,1])
        self.assertEqual(b["allocation_id"],c["allocation_id"])
        self.oid=oid
        approval=answer(self.state()["pending"],"APPROVE")
        self.apply("decision",approval)
        self.restart()
        self.assertEqual(self.apply("decision",approval)["stage"],"PUBLISHED")
        with self.store.transaction(oid) as (_,order):
            self.assertTrue(order.download("MANAGER")["ringkasan.pdf"].startswith(b"%PDF"))
            self.assertEqual(len(order.history),4)


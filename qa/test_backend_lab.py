"""Tes lintas modul. Data sintetis, transport model buatan, keputusan penguji eksplisit."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from agent.a01 import cases
from agent.a04.service import answer
from agent.a05.__main__ import simulate
from api.local import create_app
from api.workspace import Actor, Workspace, Conflict, EXAMPLE, FIELD, MANAGER


def client(space, actor=MANAGER):
    return TestClient(create_app(space, actor, writes=True))


def choose(http, gate, choice, *, key=None, version=1, expected=204):
    payload = dict(decision=choice, order_version=version, subject_id=gate["subject_id"],
                   revision=gate["revision"],reason="Pengujian sintetis")
    response = http.post("/v1/approvals/"+gate["id"]+"/decision",json=payload,
                         headers={"Idempotency-Key":key or uuid4().hex})
    if response.status_code != expected:
        raise AssertionError((response.status_code, response.text))
    return response.status_code


class BackendLab(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "sim.db"
        self.work = Workspace(self.path)
        self.http = client(self.work)

    def active(self, oid):
        response = self.http.get("/v1/approvals?active=true")
        self.assertEqual(response.status_code,200)
        return [row for row in response.json() if row["order_id"] == oid]

    def create(self):
        key = {"Idempotency-Key":uuid4().hex}
        response = self.http.post("/v1/orders",json=EXAMPLE,headers=key)
        self.assertEqual(response.status_code,200)
        self.assertEqual(self.http.post("/v1/orders",json=EXAMPLE,headers=key).json(),response.json())
        self.assertEqual(response.json()["status"],"DRAFT")
        self.assertEqual(self.http.post("/v1/orders",json=dict(EXAMPLE,target_kg=9999),headers=key).status_code,409)
        return response.json()["id"]

    def begin(self):
        oid = self.create()
        self.assertEqual(self.active(oid),[])
        self.work.confirm(MANAGER,oid,dict(order_id=oid,version=1,decision="CONFIRM"))
        self.assertEqual([e["tool"] for e in self.work.trace(MANAGER,oid,0)][:3],
                         ["get_inventory","check_documents","check_forest_overlap"])
        return oid

    def assign(self):
        oid = self.begin()
        contact, = self.active(oid)
        choose(self.http,contact,"REJECT")
        field, = self.active(oid)
        self.assertEqual(field["revision"],2)
        self.assertNotEqual(field["subject_id"],contact["subject_id"])
        self.assertEqual(self.work.tasks(FIELD,oid),[])
        choose(self.http,contact,"APPROVE",expected=409)
        key = uuid4().hex
        for _ in range(2):
            choose(self.http,field,"APPROVE",key=key)
        self.assertEqual(self.active(oid),[])
        self.assertEqual([r["farmer_id"] for r in self.work.tasks(FIELD,oid)],
                         ["F088","F089","F090","F087","F086","F085"])
        return oid, self.work.store.status(oid)["task_id"]

    def accept(self,oid,tid,codes):
        for lot in codes:
            pid = self.work.submit(FIELD,oid,tid,lot)
            self.work.review(MANAGER,oid,pid,"ACCEPT","Bukti sintetis cocok")
            self.assertRaises(Conflict,self.work.review,MANAGER,oid,pid,"ACCEPT","Ulang")

    def fresh_turn(self,oid):
        self.work.store.resume(oid,self.work.store.status(oid)["run_id"])

    def ready(self):
        return self.http.get("/v1/lots").json()["summary"]["ready"]

    def test_initial_versions_and_live_gis_context(self):
        # A post-recovery QA fixture must never supply the initial lot versions.
        with patch("agent.a01.context", side_effect=AssertionError("standalone fixture")):
            oid, tid = self.assign()
            row = next(r for r in cases() if r["id"] == "R02")
            info = self.work.source.context(row)
            self.assertFalse(info["pin_dalam_poligon"])
            self.assertTrue(info["pin_di_luar_kotak_pembatas"])
            self.assertEqual(info["geo_status"], self.work.source.plot(row["plot_code"])["status"])

        def versions():
            order = self.work.store.read(oid)[1]
            return {lot["lot_id"]: lot["lot_version"] for lot in order.lots}

        start = versions()
        self.assertEqual(set(start.values()), {1})
        proof = self.work.submit(FIELD, oid, tid, "L085")
        self.assertEqual(versions(), start)
        self.work.review(MANAGER, oid, proof, "ACCEPT", "Sesuai contoh sintetis")
        self.assertEqual(versions(), {**start, "L085": 2})

    def test_t03_t04_t05_t06_t12(self):
        oid,tid = self.assign()
        pending = self.work.submit(FIELD,oid,tid,"L085")
        data = self.http.get("/v1/lots").json()
        self.assertEqual(data["summary"], dict(ready=8500,missing=1800,held=1700,allocated=2000,total=14000))
        self.assertEqual(next(lot for lot in data["items"] if lot["lot_code"]=="L085")["evidence_status"],"PENDING_REVIEW")
        self.assertRaises(PermissionError,self.work.review,FIELD,oid,pending,"ACCEPT","Tidak berhak")
        self.work.review(MANAGER,oid,pending,"REJECT","Bukti kurang")
        self.assertEqual(self.ready(),8500)
        self.accept(oid,tid,["L085","L086","L087","L088"])
        self.assertEqual(self.ready(),9500)
        self.assertFalse(self.active(oid))
        self.accept(oid,tid,["L089","L090"])
        self.assertEqual(self.ready(),10300)
        old, = self.active(oid)
        self.assertEqual(old["gate"],"G2")
        store = self.work.store
        self.fresh_turn(oid)
        s, order = store.read(oid)
        plans = {st:p["cost_idr"] for p in order.result["plans"] for st in p["strategies"]}
        self.assertEqual(plans,dict(FAST=848500000,BALANCED=847000000,INCLUSIVE=850000000))
        # A04 memakai aksi internal tersendiri, bukan jenis decision baru di API.
        s = store.apply(oid,"decision",answer(s["pending"],"REQUEST_RESERVE"),"MANAGER")
        self.assertEqual(s["stage"],"WAIT_CONFIRM_DATE")
        self.assertFalse(self.active(oid))
        s = store.apply(oid,"decision",answer(s["pending"],"APPROVE"),"MANAGER")
        self.assertEqual(self.http.get("/v1/orders/"+oid).json()["order_version"],2)
        order = store.read(oid)[1]
        self.assertEqual((order.result["available_kg"],order.selected["kg"],order.selected["farmer_count"],
                          order.selected["cost_idr"]),(10150,10000,88,847000000))
        self.assertEqual(order.delta["lot_keluar"],["L079","L081"])
        self.assertEqual(order.delta["lot_masuk"],["L087"])
        choose(self.http,old,"APPROVE",expected=409)
        g2, = self.active(oid)
        choose(self.http,g2,"APPROVE",version=2)
        alloc = store.status(oid)["allocation_id"]
        self.assertEqual(self.ready(),300)
        store.apply(oid,"preview",alloc,"MANAGER")
        self.assertRaises(PermissionError,store.read(oid)[1].download,"MANAGER")
        g3, = self.active(oid)
        self.assertEqual(g3["gate"],"G3")
        for _ in range(2):
            choose(self.http,g3,"APPROVE",version=2,key="terbit-simulasi")
        final = store.read(oid)[1]
        self.assertEqual(final.stage,"PUBLISHED")
        self.assertRaises(PermissionError,final.download,"FIELD")
        package = final.download("MANAGER")
        self.assertTrue(package["ringkasan.pdf"].startswith(b"%PDF"))
        self.assertEqual(len(json.loads(package["kebun.geojson"])["features"]),88)
        self.assertEqual(sum(e["tool"]=="G3" for e in store.trace(oid)),1)

    def test_t08_concurrent_orders(self):
        jobs = []
        for user in (MANAGER,Actor("sim-pengurus-2","MANAGER",MANAGER.coop)):
            oid,tid = self.assign()
            self.accept(oid,tid,[f"L{i:03}" for i in range(85,91)])
            gate, = self.active(oid)
            jobs.append((client(self.work,user),oid,gate))
        def claim(job):
            http,oid,gate=job
            resp = http.post("/v1/approvals/"+gate["id"]+"/decision",
                json=dict(decision="APPROVE",order_version=1,subject_id=gate["subject_id"],
                          revision=gate["revision"],reason="Tes T08"),headers={"Idempotency-Key":"T08"})
            return resp.status_code,oid
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = sorted(pool.map(claim,jobs))
        self.assertEqual([n for n,_ in results],[204,409])
        winner, other = (oid for _,oid in results)
        with self.work.db.tx() as db:
            claims = db.execute("SELECT lot,oid FROM claims").fetchall()
        self.assertEqual({oid for _,oid in claims},{winner})
        self.assertEqual(len(claims),len(self.work.store.read(winner)[1].selected["lot_ids"]))
        self.assertIsNone(self.work.store.status(other)["allocation_id"])
        self.assertEqual(self.active(other),[])
        self.assertFalse(any(e["tool"]=="G2" for e in self.work.store.trace(other)))

    def test_t10_restart(self):
        oid,tid = self.assign()
        self.assertEqual(simulate(self.work.store,oid,"503"),(None,2))
        recovered = Workspace(self.path)
        state = recovered.store.status(oid)
        self.assertEqual(state["paused"],"HTTP_503")
        recovered.store.resume(oid,state["run_id"])
        self.assertEqual(simulate(recovered.store,oid,"OK"),("REQUEST_LOCATION",1))
        self.assertEqual(simulate(recovered.store,oid,"OK"),("REQUEST_LOCATION",0))
        self.assertEqual(recovered.store.status(oid)["task_id"],tid)
        events = self.http.get("/v1/orders/"+oid+"/events?after_seq=4").json()
        self.assertEqual([e["seq"] for e in events],list(range(5,len(events)+5)))
        self.assertEqual([e["result_code"] for e in events if e["tool"]=="inspect_reply"],["HTTP_503","OK"])
        self.assertNotIn("balasan",json.dumps(events).lower().replace("balasan ditinjau",""))
        self.assertNotIn("checkpoint",json.dumps(events))

    def test_confirmation_requires_manager_and_integer_version(self):
        oid=self.create()
        body=dict(order_id=oid,version=1,decision="CONFIRM")
        self.assertRaises(PermissionError,self.work.confirm,FIELD,oid,body)
        self.assertRaises(ValueError,self.work.confirm,MANAGER,oid,dict(body,version=True))
        self.assertEqual(self.work.order(oid)["status"],"DRAFT")
        self.assertEqual(self.work.trace(MANAGER,oid,0),[])

    def test_reject_g3_keeps_allocation(self):
        oid,tid=self.assign()
        self.accept(oid,tid,[f"L{i:03}" for i in range(85,91)])
        self.fresh_turn(oid)
        g2,=self.active(oid)
        choose(self.http,g2,"APPROVE")
        store=self.work.store
        alloc=store.status(oid)["allocation_id"]
        store.apply(oid,"preview",alloc,"MANAGER")
        g3,=self.active(oid)
        choose(self.http,g3,"REJECT")
        choose(self.http,g3,"APPROVE",expected=409)
        state,order=store.read(oid)
        self.assertEqual(state["stage"],"PRIVATE")
        self.assertEqual(state["allocation_id"],alloc)
        self.assertEqual(self.ready(),300)
        self.assertRaises(PermissionError,order.download,"MANAGER")

    def test_t01_batch_retry_rollback_and_isolation(self):
        from api.batch import import_demo, validate
        from api.synthetic_gis import FILES
        raw = FILES[3].read_bytes()
        with self.work.db.tx() as db:
            for _ in range(2):
                result = import_demo(db,raw,self.work.source, self.work.source.start)
                self.assertEqual(result, {"inserted":0,"total_kg":14000})
            malformed = raw.replace(b"L002",b"L001").replace(b"L003,ARABIKA,A,100,",b"L003,ARABIKA,A,0,")
            with self.assertRaises(ValueError) as cm:
                import_demo(db,malformed,self.work.source,self.work.source.start)
            self.assertIn("Baris 3",str(cm.exception))
            self.assertIn("Baris 4",str(cm.exception))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM demo_lots").fetchone()[0],100)
        self.assertRaises(ValueError, validate, b"a"*1000001, {}, self.work.source.start)
        other = Workspace(self.path.with_name("isolated.db"))
        self.begin()
        self.assertEqual(client(other).get("/v1/orders").json(),[])
        self.assertEqual(client(other).get("/v1/lots").json()["summary"]["total"],14000)
        self.assertEqual(FILES[3].read_bytes(),raw)

    def test_t16_mixed_replacement_never_authorized(self):
        from planner import plan_lots
        oid,tid = self.assign()
        self.accept(oid,tid,["L085","L086","L087","L088"])
        self.assertEqual(self.work.no_reply(FIELD,oid,tid,"L089"),500)
        state,order = self.work.store.read(oid)
        lots = order.snapshot()[1]
        for lot in lots:
            if lot["lot_id"] in ("L089","L090"):
                lot.update(eligible=True,physically_separate=False,evidence_state="COMPLETE")
        result = plan_lots(dict(order.order,replacement=True),lots)
        self.assertEqual(result["available_kg"],9500)
        self.assertEqual(result["skipped_kg"]["NOT_SEPARATE"],800)
        self.assertEqual(result["plans"],[])
        self.assertEqual(state["events"][-1]["next_action"],"MANAGER")
        self.assertIsNone(state["pending"])
        self.assertEqual(self.work.order(oid)["target_kg"],10000)

    def test_t11_role_and_payload(self):
        oid = self.begin()
        gate, = self.active(oid)
        for actor in (FIELD,Actor("sim-pengurus","MANAGER","luar")):
            http = client(self.work,actor)
            choose(http,gate,"APPROVE",expected=403)
            for path in ("/lots","/approvals?active=true","/orders","/orders/"+oid+"/events"):
                self.assertEqual(http.get("/v1"+path).status_code,403)
        self.assertEqual(self.http.post("/v1/orders",json=EXAMPLE).status_code,422)
        for bad in (dict(EXAMPLE,budget_idr=None),dict(EXAMPLE,role="MANAGER"),dict(EXAMPLE,target_kg=True)):
            self.assertEqual(self.http.post("/v1/orders",json=bad,headers={"Idempotency-Key":"bad"}).status_code,422)
        self.assertEqual(self.work.tasks(FIELD,oid),[])
        self.assertEqual(self.http.get("/v1/orders/"+oid+"/events?after_seq=-1").status_code,422)

    def test_t13_t14_t16_t17(self):
        oid,tid = self.assign()
        store = self.work.store
        for _ in range(2):
            self.assertEqual(self.work.no_reply(FIELD,oid,tid,"L086"),1500)
        self.assertEqual(sum(e["tool"]=="no_reply" for e in store.trace(oid)),1)
        # Tanggapan model sengaja salah. Ini menguji pengaman, bukan akurasi Gemini.
        contexts=[]
        def transport(row,context,key,model,metrics):
            self.assertEqual(key,"")
            contexts.append(context)
            metrics["attempts"]=1
            return dict(action="CLARIFY",question="Boleh dijelaskan?",summary="Perlu tinjauan",flag_old_pin=False)
        def inspect(row,task=tid):
            return self.work.inspect_case(FIELD,oid,task,row["id"],row,transport=transport)
        rows = {r["id"]:r for r in cases()}
        self.assertRaises(PermissionError,inspect,rows["R02"],"tugas-lain")
        self.assertRaises(PermissionError, self.work.submit, Actor("asing","FIELD",FIELD.coop),oid,tid,"L086")
        self.assertRaises(ValueError,inspect,rows["R03"])
        self.assertEqual(contexts,[])
        with patch("urllib.request.urlopen",side_effect=AssertionError("akses eksternal")):
            for name,expected in (("R02","CONFIRM_PIN"),("R06","REQUEST_LOCATION"),
                                  ("P01","REQUEST_LOCATION"),("T17","IGNORE_INSTRUCTION")):
                self.assertEqual(inspect(rows[name]),expected)
        self.assertIs(contexts[0]["pin_dalam_poligon"],False)
        saved = store.status(oid)["completed"]
        self.assertTrue(saved["reply:R06"]["flag_old_pin"])
        self.assertTrue(saved["reply:R06"]["requires_g1"])
        self.assertFalse(saved["reply:T17"]["requires_g1"])
        with self.work.db.tx() as db:
            stored = db.execute("SELECT body FROM synthetic_replies WHERE reply_id='T17'").fetchone()[0]
            self.assertEqual(stored, rows["T17"]["balasan"])
            self.assertEqual(db.execute("SELECT COUNT(*) FROM synthetic_replies").fetchone()[0],4)
        self.assertRaises(Conflict,self.work.no_reply,FIELD,oid,tid,"L085")
        self.assertEqual(self.ready(),8500)
        self.assertEqual(store.status(oid)["stage"],"WAITING_DATA")
        self.assertEqual(self.active(oid),[])
        self.assertNotIn(rows["T17"]["balasan"],json.dumps(store.trace(oid)))

    def test_t15_t18_t19(self):
        from collections import Counter
        self.assertEqual(Counter(r["status"] for r in self.work.source.checks.values()),dict(CLEAR=95,REVIEW=4,UNKNOWN=1))
        def plot(code):
            return self.http.get("/v1/plots/"+code+"/checks").json()
        self.assertEqual(plot("P001")["loss_after_2020_ha"],0)
        self.assertGreater(plot("P091")["cover_2020_ha"],0)
        self.assertGreater(plot("P092")["overlap_ha"],0)
        self.assertGreater(plot("P093")["loss_after_2020_ha"],0)
        self.assertEqual(plot("P094")["status"],"UNKNOWN")
        self.assertIsNone(plot("P094")["overlap_ha"])
        self.assertEqual(plot("P095")["hold_reason"],"AREA_MISMATCH")
        self.assertEqual(self.work.source.get_plot_history("P095")["luas_surat_ha"],2.5)
        self.assertTrue(self.work.source.get_plot_history("P095")["panen_kg"])
        self.assertEqual(self.http.get("/v1/plots/P999/checks").status_code,404)

    def test_t20_stale_g3(self):
        oid,tid=self.assign()
        self.accept(oid,tid,[f"L{i:03}" for i in range(85,91)])
        self.fresh_turn(oid)
        gate,=self.active(oid)
        choose(self.http,gate,"APPROVE")
        store=self.work.store
        store.apply(oid,"preview",store.status(oid)["allocation_id"],"MANAGER")
        g3,=self.active(oid)
        with patch("api.synthetic_gis.version",return_value="versi-lain"):
            choose(self.http,g3,"APPROVE",expected=409)
        self.assertEqual(store.status(oid)["stage"],"WAIT_G3")

    def test_preview_is_read_only(self):
        app=TestClient(create_app(self.work,origin="http://127.0.0.1:3033"))
        self.assertEqual(app.post("/v1/orders",json=EXAMPLE).status_code,403)
        self.assertEqual(app.get("/v1/me",headers={"Origin":"https://example.invalid"}).status_code,403)
        good=app.get("/v1/me",headers={"Origin":"http://127.0.0.1:3033"})
        self.assertEqual(good.headers["x-siapeudr-data"],"synthetic")
        self.assertIn("X-SiapEUDR-Data",good.headers["access-control-expose-headers"])

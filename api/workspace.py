"""Laboratorium B02–B04. Satu ruang sintetis per SQLite. Bukan penyimpanan produksi."""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
import json
import sqlite3
from uuid import uuid4

from langgraph.types import Command

from agent import pilot
from agent.a02 import flow
from agent.a02.checks import ROOT
from agent.a03 import flow as g1_flow
from agent.a03.service import DemoService, decision, digest
from agent.a04.service import answer
from agent.a05.recovery import Recovery
from api.synthetic_gis import Source, Tools, FILES
from api.batch import import_demo

EXAMPLE = json.loads((ROOT / "contoh-integrasi.json").read_text(encoding="utf-8-sig"))["create_order"]


@dataclass(frozen=True)
class Actor:
    user: str
    role: str
    coop: str


MANAGER = Actor("sim-pengurus", "MANAGER", "demo-gayo")
FIELD = Actor("sim-petugas", "FIELD", "demo-gayo")


class Conflict(ValueError):
    pass


class LocalService(DemoService):
    """Izin, perubahan agen, pencatatan deduplikasi dan reservasi dalam satu transaksi."""
    def __init__(self, path, reader):
        self.connection = ContextVar("local_service_connection", default=None)
        super().__init__(path, reader)
        with self.tx() as db:
            db.execute("CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY, body TEXT NOT NULL)")
            db.execute("""CREATE TABLE IF NOT EXISTS requests(
                actor TEXT, route TEXT, token TEXT, signature TEXT, result TEXT,
                PRIMARY KEY(actor,route,token))""")
            db.execute("CREATE TABLE IF NOT EXISTS claims(lot TEXT PRIMARY KEY, oid TEXT, allocation TEXT)")
            db.execute("""CREATE TABLE IF NOT EXISTS proofs(
                id TEXT PRIMARY KEY, oid TEXT, task TEXT, lot TEXT, status TEXT, reviewer TEXT)""")
            db.execute("""CREATE UNIQUE INDEX IF NOT EXISTS pending_lot ON proofs(oid,lot)
                WHERE status IN ('PENDING_REVIEW','ACCEPT')""")
            db.execute("""CREATE TABLE IF NOT EXISTS synthetic_replies(
                oid TEXT, task TEXT, reply_id TEXT, plot TEXT, body TEXT, signature TEXT,
                PRIMARY KEY(oid,task,reply_id))""")

    @contextmanager
    def tx(self):
        db = self.connection.get()
        if db is not None:
            yield db
            return
        with super().tx() as db:
            token = self.connection.set(db)
            try:
                yield db
            finally:
                self.connection.reset(token)


def fields(draft):
    data = draft.copy()
    data["quantity"] = str(data.pop("target_kg")) + " kg"
    data["budget"] = "Rp" + str(data.pop("budget_idr"))
    return data


def require_manager(actor):
    if actor not in (MANAGER, Actor("sim-pengurus-2", "MANAGER", MANAGER.coop)):
        raise PermissionError("Sesi pengurus simulasi diperlukan")


class Workspace:
    def __init__(self, path, source=None):
        self.source = source or Source()
        self.store = Recovery(path, self.source.read, service_factory=LocalService)
        self.db = self.store.db
        with self.db.tx() as db:
            import_demo(db,FILES[3].read_bytes(),self.source,self.source.start)
            self.source.rows = {code:json.loads(data) for code,data in
                                db.execute("SELECT code,body FROM demo_lots ORDER BY rowid")}

    def once(self, actor, route, key, body, operation):
        require_manager(actor)
        if not isinstance(key,str) or not key.strip():
            raise ValueError("Idempotency-Key diperlukan")
        with self.db.tx() as db:
            pk = actor.user, route, key
            sig = digest(body)
            row = db.execute("SELECT signature,result FROM requests WHERE actor=? AND route=? AND token=?", pk).fetchone()
            if row:
                if row[0] != sig:
                    raise Conflict("Kunci digunakan untuk isi berbeda")
                return json.loads(row[1])
            result = operation(db)
            db.execute("INSERT INTO requests VALUES(?,?,?,?,?)", (*pk, sig, json.dumps(result)))
            return result

    def create(self, actor, draft, key):
        def save(db):
            # Kunci laboratorium pada masukan sintetis yang telah disepakati.
            if digest(draft) != digest(EXAMPLE):
                raise ValueError("Laboratorium hanya menerima contoh sintetis DE-01 lengkap")
            oid = uuid4().hex
            db.execute("INSERT INTO drafts VALUES(?,?)", (oid, json.dumps(draft)))
            return self.order(oid)
        return self.once(actor, "/v1/orders", key, draft, save)

    def order(self, oid):
        with self.db.tx() as db:
            record = db.execute("SELECT body FROM drafts WHERE id=?", (oid,)).fetchone()
            if not record:
                raise KeyError("Pesanan tidak ditemukan")
            data = json.loads(record[0])
            status, version = "DRAFT", 1
            if db.execute("SELECT 1 FROM sessions WHERE id=?", (oid,)).fetchone():
                session = self.db.get(oid)
                status = "BLOCKED" if session["stage"]=="BLOCKED" else "WAITING_DATA"
                if session["action"]:
                    state, order = self.store.read(oid)
                    version = state["version"]
                    data.update({k:order.order[k] for k in data})
                    status = {"WAIT_G2":"READY","ALLOCATED":"ALLOCATED","WAIT_G3":"ALLOCATED",
                              "PRIVATE":"ALLOCATED","PUBLISHED":"PUBLISHED","BLOCKED":"BLOCKED",
                              "WAIT_CONFIRM_DATE":"WAITING_DATA","WAITING_DATA":"WAITING_DATA"}[state["stage"]]
            return dict(id=oid, **data, status=status, order_version=version)

    def confirm(self, actor, oid, confirmation, ask=None):
        """Konfirmasi A02 eksplisit dari penguji. Tidak diasumsikan sebagai body POST /runs."""
        require_manager(actor)
        with self.db.tx():
            order = self.order(oid)
            if order["status"] != "DRAFT":
                raise Conflict("Bukan draf")
            values = fields({k:order[k] for k in EXAMPLE})
            graph = flow.build(lambda _:values, Tools(self.source), actor.role)
            cfg = {"configurable":{"thread_id":oid}}
            initial = graph.invoke(dict(order_id=oid,version=1,text="DE-01 sintetis terstruktur"), cfg)
            if initial["stage"] != "WAIT_CONFIRM" or initial["draft"] != EXAMPLE:
                raise ValueError("Draf belum valid")
            if ask:
                # Izin draf tetap diperiksa A02. Setelah itu Gemini memilih alat dan usulan G1.
                state = {**initial, **flow.decide(initial, confirmation, actor.role)}
                if state["stage"] != "CHECKING":
                    raise ValueError("Konfirmasi gagal")
                checked, plan = pilot.investigate(ask, state, Tools(self.source), self.source.read)
                return self.db.begin(checked, plan)
            checked = graph.invoke(Command(resume=confirmation),cfg)
            if checked["stage"] != "WAITING_DATA":
                raise ValueError("Konfirmasi gagal atau skenario di luar uji")
            return self.db.begin(checked)

    def pending(self, oid):
        session = self.db.get(oid)
        if not session["action"]:
            return session["pending"]
        state, order = self.store.read(oid)
        if state["stage"] == "WAIT_G2":
            with self.db.tx() as db:
                locked = {r[0] for r in db.execute("SELECT lot FROM claims")}
                if locked.intersection(order.selected["lot_ids"]):
                    return None
        return None if state["paused"] or state["inflight"] else state["pending"]

    def approvals(self, actor):
        require_manager(actor)
        with self.db.tx() as db:
            result = []
            for oid, in db.execute("SELECT id FROM sessions ORDER BY rowid"):
                gate = self.pending(oid)
                if not gate or gate["gate"] not in ("G1","G2","G3"):
                    continue
                label = {"G1":gate.get("reason"),"G2":"Tinjau alokasi","G3":"Tinjau penerbitan"}
                result.append(dict(id="sim-"+gate["subject_id"], order_id=oid, gate=gate["gate"],
                                   subject_id=gate["subject_id"], revision=gate["revision"], active=True,
                                   summary="Simulasi · "+label[gate["gate"]], due_on=self.order(oid)["due_on"]))
            return result

    def decide(self, actor, aid, body, key, plan=None):
        def run(db):
            active = next((a for a in self.approvals(actor) if a["id"]==aid), None)
            if not active:
                raise Conflict("Izin tidak aktif")
            oid = active["order_id"]
            gate = self.pending(oid)
            if any(gate[k] != body[k] or type(gate[k]) is not type(body[k])
                   for k in ("order_version","subject_id","revision")):
                raise Conflict("Subjek atau versi kedaluwarsa")
            choice, reason = body["decision"], body["reason"]
            if choice not in ("APPROVE","REJECT"):
                raise ValueError("Gunakan keputusan PRD")
            if gate["gate"] == "G1":
                graph = g1_flow.build(self.db,actor.role,plan)
                cfg = {"configurable":{"thread_id":oid}}
                state = graph.invoke({"order_id":oid},cfg)
                if state["__interrupt__"][0].value != gate:
                    raise Conflict("G1 berubah")
                session = graph.invoke(Command(resume=decision(gate, choice, reason)),cfg)["session"]
                if session["action"]:
                    self.store.attach(oid)
                if session["stage"]=="BLOCKED" and not session["history"]:
                    raise Conflict("Stok berubah")
            else:
                state = self.store.apply(oid,"decision",answer(gate,choice,reason),actor.role)
                if gate["gate"]=="G2" and choice=="APPROVE":
                    order = self.store.read(oid)[1]
                    try:
                        db.executemany("INSERT INTO claims VALUES(?,?,?)",
                            [(code,oid,state["allocation_id"]) for code in order.allocation["plan"]["lot_ids"]])
                    except sqlite3.IntegrityError as err:
                        raise Conflict("Lot sedang dialokasikan") from err
                if gate["gate"]=="G3" and choice=="APPROVE":
                    order = self.store.read(oid)[1]
                    locked = {r[0] for r in db.execute("SELECT lot FROM claims WHERE oid=? AND allocation=?",
                                                       (oid,state["allocation_id"]))}
                    if locked != set(order.allocation["plan"]["lot_ids"]):
                        raise Conflict("Reservasi berubah")
        return self.once(actor, "/v1/approvals/"+aid+"/decision", key, body, run)

    def tasks(self, actor, oid):
        if actor != FIELD:
            require_manager(actor)
        session = self.db.get(oid)
        action = session["action"]
        if not action or action["type"] != "FIELD_TASK":
            return []
        return action["items"]

    def submit(self, actor, oid, task_id, code):
        """Penanda uji internal. Tidak menerima berkas atau data pribadi."""
        if actor != FIELD:
            raise PermissionError("Bukan petugas simulasi yang ditunjuk")
        with self.db.tx() as db:
            state, order = self.store.read(oid)
            if (state["task_id"] != task_id or order.stage != "WAITING_DATA"
                    or not any(code in c["lot_ids"] for c in self.tasks(actor,oid))):
                raise PermissionError("Di luar penugasan")
            pid = uuid4().hex
            try:
                db.execute("INSERT INTO proofs VALUES(?,?,?,?,'PENDING_REVIEW',NULL)", (pid,oid,task_id,code))
            except sqlite3.IntegrityError as err:
                raise Conflict("Bukti sudah ada") from err
            return pid

    def review(self, actor, oid, proof, choice, reason):
        require_manager(actor)
        if choice not in ("ACCEPT","REJECT") or not reason.strip():
            raise ValueError("Keputusan dan alasan diperlukan")
        with self.db.tx() as db:
            row = db.execute("SELECT task,lot FROM proofs WHERE id=? AND oid=? AND status='PENDING_REVIEW'",
                             (proof,oid)).fetchone()
            if not row or row[0] != self.store.status(oid)["task_id"]:
                raise Conflict("Bukti tidak lagi aktif")
            if choice == "ACCEPT":
                self.store.apply(oid,"evidence",[row[1]],actor.role)
            db.execute("UPDATE proofs SET status=?,reviewer=? WHERE id=?", (choice,actor.user,proof))

    def inspect_case(self, actor, oid, task_id, reply_id, row, *, transport):
        """Titik uji T13/T14/T17. Hanya kasus sintetis, transport eksplisit tanpa kredensial."""
        from agent import a01
        if actor != FIELD or not self.tasks(actor,oid):
            raise PermissionError("Petugas atau daftar tugas tidak cocok")
        if row not in a01.cases() or reply_id != row["id"] or not callable(transport):
            raise ValueError("Di luar korpus sintetis A01")
        # Isi sintetis tetap data. Hanya hasil pemeriksaan yang masuk jejak.
        with self.db.tx() as db:
            state,order = self.store.read(oid)
            if task_id != state["task_id"]:
                raise PermissionError("Tugas tidak cocok")
            if not any(lot["plot_id"]==row["plot_code"] and lot["lot_id"] in order.candidates
                       and lot["lot_id"] not in order.accepted for lot in order.lots):
                raise ValueError("Di luar kasus yang terbuka")
            if state["paused"] or state["inflight"] or order.stage!="WAITING_DATA":
                raise Conflict("Sesi belum siap")
            pk = (oid,task_id,reply_id)
            saved = db.execute("SELECT signature FROM synthetic_replies WHERE oid=? AND task=? AND reply_id=?",
                               pk).fetchone()
            if saved and saved[0] != digest(row):
                raise Conflict("Balasan berbeda untuk ID yang sama")
            if not saved:
                db.execute("INSERT INTO synthetic_replies VALUES(?,?,?,?,?,?)",
                           (*pk,row["plot_code"],row["balasan"],digest(row)))
        def context(item):
            state, order = self.store.read(oid)
            if state["task_id"] != task_id:
                raise PermissionError("Tugas tidak sesuai")
            info = self.source.context(item)
            info.update(ready_kg=order.result["available_kg"],shortage_kg=order.result["shortfall_kg"],
                        due_on=order.order["due_on"],target_kg=order.order["target_kg"])
            return info
        return self.store.inspect(oid, reply_id, row, "", "simulasi", task_id=task_id,
                                  context_provider=context, inspector=transport)

    def no_reply(self, actor, oid, task_id, lot_code):
        """T16 saat petugas melaporkan belum ada jawaban. Waktu kedaluwarsa milik server."""
        if actor != FIELD or not any(lot_code in task["lot_ids"] for task in self.tasks(actor,oid)):
            raise PermissionError("Butir di luar penugasan")
        with self.db.tx() as db, self.store.transaction(oid) as (state, order):
            if (state["task_id"] != task_id or order.stage != "WAITING_DATA"
                    or lot_code in order.accepted or state["paused"] or state["inflight"]):
                raise Conflict("Butir tidak aktif")
            if db.execute(
                    "SELECT 1 FROM proofs WHERE oid=? AND lot=? AND status='PENDING_REVIEW'",
                    (oid,lot_code)).fetchone():
                raise Conflict("Ada bukti menunggu tinjauan")
            # Jangan menyimpulkan tidak ada jawaban dari timeout model.
            plot = next(lot["plot_id"] for lot in order.lots if lot["lot_id"]==lot_code)
            if plot in state.get("reply_plots",{}).values() or db.execute(
                    "SELECT 1 FROM synthetic_replies WHERE oid=? AND task=? AND plot=?",
                    (oid,task_id,plot)).fetchone():
                raise Conflict("Sudah ada balasan")
            key = "no_reply:"+lot_code
            if key not in state["completed"]:
                from time import perf_counter
                from agent.a05.recovery import event, reserve
                start = perf_counter()
                reserve(state)
                state["completed"][key] = {"stage":order.stage}
                event(state, "no_reply", "NO_REPLY",
                      "Belum ada jawaban. Tinjau pasokan terpisah atau minta arahan pengurus.",
                      start, "MANAGER")
            return order.result["shortfall_kg"]

    def trace(self, actor, oid, after):
        require_manager(actor)
        with self.db.tx() as db:
            self.order(oid)
            if not db.execute("SELECT 1 FROM sessions WHERE id=?", (oid,)).fetchone():
                return []
            session = self.db.get(oid)
            events = self.store.trace(oid, after) if session["action"] else session["events"]
            return [{k:e[k] for k in ("seq","tool","result_code","duration_ms","summary","next_action",
                                      "reason","model") if k in e}
                    for e in events if e["seq"]>after]

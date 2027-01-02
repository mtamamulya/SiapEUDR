"""Satu sesi DE-01 lokal. Hanya alat sintetis. Jalankan sebagai python -m api.agent_lab."""
from contextlib import asynccontextmanager
from datetime import date, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock
from typing import Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import Field

from agent import a01, pilot
from agent.a02.draft import DEMO, FIELDS, normalize
from agent.a03.service import digest
from agent.a04.service import answer
from api import agent_language as language
from api.local import StrictInput, stock
from api.workspace import EXAMPLE, FIELD, MANAGER, Workspace, Conflict

ORIGIN = "http://127.0.0.1:3041"
READ_REPLY = ("INSPECT", "INSPECT_CONTACT")
PLANNING = ("CONFIRM", "REJECT")


class Instruction(StrictInput):
    text: str = Field(min_length=1, max_length=900)
    engine: language.Engine = "local"


class Command(StrictInput):
    token: str = Field(pattern="^[a-f0-9]{32}$")
    action: Literal["CONFIRM", "APPROVE", "REJECT", "REQUEST_RESERVE", "SUBMIT", "ACCEPT", "RETURN",
                    "PREVIEW", "INSPECT", "INSPECT_CONTACT", "RESUME"]
    engine: language.Engine = "local"
    sample_pin: bool = False
    reply: str = Field(default="", max_length=500)
    values: dict[str, str] | None = None
    reason: str = Field(default="", max_length=250)
    lots: list[str] = Field(default_factory=list, max_length=6)


def plan_summary(plan):
    return {k: plan[k] for k in ("strategies", "reasons", "lot_ids", "kg", "cost_idr", "farmer_count", "ready_on")}


class Lab:
    def __init__(self):
        self.lock = RLock()
        self.inspecting = False
        self.last = None
        self.start(EXAMPLE)

    def start(self, draft, ask=None):
        self.install(self.prepare(draft, ask))

    @staticmethod
    def prepare(draft, ask=None):
        # Sesi baru hanya saat lab mulai atau setelah konfirmasi draf.
        folder = TemporaryDirectory(prefix="siap-agen-")
        try:
            space = Workspace(Path(folder.name) / "lab.sqlite")
            oid = space.create(MANAGER, draft, uuid4().hex)["id"]
            space.confirm(MANAGER, oid, dict(order_id=oid, version=1, decision="CONFIRM"), ask)
        except Exception:
            folder.cleanup()
            raise
        return folder, space, oid

    def install(self, prepared):
        folder, space, oid = prepared
        old = getattr(self, "folder", None)
        self.folder, self.space, self.oid = folder, space, oid
        self.clarification = None
        self.token = uuid4().hex
        if old:
            old.cleanup()

    def proofs(self):
        with self.space.db.tx() as db:
            return {lot: (pid, status) for pid, lot, status in db.execute(
                "SELECT id,lot,status FROM proofs WHERE oid=? ORDER BY rowid", (self.oid,))}

    def snapshot(self):
        with self.lock:
            w, oid = self.space, self.oid
            session = w.db.get(oid)
            gate = w.pending(oid)
            info = w.order(oid)
            inventory = stock(w)["summary"]
            cases = session["cases"]
            result = dict(token=self.token, order=info, example=DEMO, inventory=inventory,
                          stage=session["stage"], cases=cases, events=w.trace(MANAGER, oid, 0),
                          clarification=self.clarification, gemini_model=language.settings()[1].split(",")[0] or None,
                          paused=None, inspecting=self.inspecting,
                          gate={k: gate[k] for k in ("gate", "revision", "mode", *(("reason", "model") if "model" in gate else ())) if k in gate} if gate else None,
                          action=None, proofs={}, plans=[], selected=None, package=None, delta=None,
                          available=inventory["ready"], reserve_date=None)
            if session["action"]:
                state, order = w.store.read(oid)
                if state["paused"]:
                    result["paused"] = dict(code=state["paused"], attempts=state["attempts"],
                                            message=language.failure(state["paused"]))
                result.update(stage=state["stage"], action=session["action"]["type"],
                              proofs={lot: status for lot, (_, status) in self.proofs().items()},
                              available=order.result["available_kg"],
                              plans=[plan_summary(p) for p in order.result["plans"]],
                              selected=plan_summary(order.selected) if order.selected else None,
                              delta=order.delta)
                if not order.reserved_day and state["stage"] in ("WAIT_G2", "WAIT_CONFIRM_DATE"):
                    result["reserve_date"] = (date.fromisoformat(info["due_on"]) - timedelta(days=1)).isoformat()
                if order.package:
                    files = order.package["files"]
                    result["package"] = dict(revision=order.manifest["revision"], files=order.manifest["files"],
                                             plots=len(json.loads(files["kebun.geojson"])["features"]))
            return result

    def parse(self, body):
        return language.parse_instruction(body.text, body.engine)

    def change(self, cmd):
        with self.lock:
            fingerprint = digest(cmd.model_dump())
            if self.inspecting:
                raise Conflict("Pemeriksaan masih berjalan")
            if fingerprint == self.last:
                return self.snapshot()
            if cmd.token != self.token:
                raise Conflict("Sesi berubah")
            if cmd.action not in READ_REPLY and (cmd.reply or cmd.sample_pin
                    or (cmd.engine != "local" and cmd.action not in PLANNING)):
                raise HTTPException(422, "Model hanya digunakan untuk penafsiran teks dan penyusunan rencana.")
            if self.space.db.get(self.oid)["action"]:
                state = self.space.store.status(self.oid)
                if (state["paused"] or state["inflight"]) and cmd.action != "RESUME":
                    raise HTTPException(409, "Lanjutkan sesi yang dijeda terlebih dahulu.")
            if cmd.action == "CONFIRM":
                draft, missing = normalize(cmd.values or {})
                if missing or set(cmd.values or {}) != set(FIELDS) or draft != EXAMPLE:
                    raise HTTPException(422, "Hanya contoh DE-01 lengkap yang dapat dijalankan di lab.")
                if cmd.engine == "local":
                    self.start(draft)
            thinking = cmd.engine == "gemini" and (cmd.action == "CONFIRM" or self.replanning(cmd))
            if cmd.action in READ_REPLY or thinking:
                self.inspecting = True
            elif cmd.action == "CONFIRM":
                pass
            else:
                with self.space.db.tx():
                    self.perform(cmd)
                self.token = uuid4().hex
            if not self.inspecting:
                self.last = fingerprint
                return self.snapshot()
        # Lepaskan kunci dan transaksi saat menunggu jaringan. Mutasi kedua ditolak.
        try:
            result = self.plan(cmd) if thinking else self.inspect_reply(cmd)
        except Exception:
            with self.lock:
                self.inspecting = False
            raise
        if thinking:
            with self.lock:
                self.inspecting = False
                if cmd.action == "CONFIRM":
                    self.install(result)
                else:
                    with self.space.db.tx():
                        self.perform(cmd, result)
                    self.token = uuid4().hex
                self.last = fingerprint
                return self.snapshot()
        with self.lock:
            self.inspecting = False
            self.clarification = result
            self.last = fingerprint
            self.token = uuid4().hex
            return self.snapshot()

    def replanning(self, cmd):
        """Hanya penolakan G1 yang meminta rencana baru dari Gemini, paling banyak dua kali."""
        gate = self.space.pending(self.oid)
        if cmd.action != "REJECT" or not gate or gate["gate"] != "G1" or gate["revision"] > 2:
            return False
        if not cmd.reason.strip():
            raise HTTPException(422, "Isi alasan keputusan pengurus.")
        return True

    def charge(self):
        """Lab lokal tidak memiliki kuota."""

    def plan(self, cmd):
        """Gemini memilih alat dan usulan. Penerapan tetap lewat perform dan gerbang G1."""
        if cmd.action == "CONFIRM":
            language.credentials("")
            self.charge()
            return language.think("", lambda ask: self.prepare(EXAMPLE, ask))
        reason = cmd.reason.strip()
        language.credentials(reason)
        self.charge()
        session = self.space.db.get(self.oid)
        lots = self.space.source.read(session["order"])[1]
        return language.think(reason, lambda ask: pilot.replan(ask, session, lots, reason))

    def perform(self, cmd, plan=None):
        w, oid = self.space, self.oid
        gate, action, reason = w.pending(oid), cmd.action, cmd.reason.strip()
        if action in ("REJECT", "ACCEPT", "RETURN") and not reason:
            raise HTTPException(422, "Isi alasan keputusan pengurus.")
        if action == "RESUME":
            if not w.db.get(oid)["action"]:
                raise Conflict("Tidak ada sesi yang dijeda")
            state = w.store.status(oid)
            if not state["paused"] or state["inflight"]:
                raise Conflict("Sesi tidak dijeda")
            w.store.resume(oid, state["run_id"])
            return
        if action in ("SUBMIT", "ACCEPT", "RETURN"):
            self.evidence(cmd.lots, action, reason)
            return
        if action == "PREVIEW":
            if not w.db.get(oid)["action"] or w.store.status(oid)["stage"] != "ALLOCATED":
                raise Conflict("G2 belum disetujui")
            self.next_turn()
            w.store.apply(oid, "preview", w.store.status(oid)["allocation_id"], MANAGER.role)
            return
        if not gate:
            raise Conflict("Tidak ada keputusan aktif")
        if gate["gate"] != "G1":
            self.next_turn()
        if action == "REQUEST_RESERVE" or gate["gate"] == "CONFIRM_DATE":
            if gate["gate"] not in ("G2", "CONFIRM_DATE"):
                raise Conflict("Di luar G2")
            w.store.apply(oid, "decision", answer(gate, action, reason), MANAGER.role)
            return
        body = {k: gate[k] for k in ("subject_id", "revision", "order_version")}
        w.decide(MANAGER, "sim-" + gate["subject_id"], dict(body, decision=action, reason=reason), cmd.token, plan)

    def inspect_reply(self, cmd):
        """C03 menyajikan hasil A01 dalam cakupan penugasan yang sudah disetujui."""
        w, oid = self.space, self.oid
        lots, reply = cmd.lots, cmd.reply.strip()
        approved = w.db.get(oid)["action"]
        if not approved or len(lots) != 1 or not reply:
            raise Conflict("Pilih satu lot dari usulan yang telah disetujui")
        if cmd.action == "INSPECT_CONTACT":
            if approved["type"] != "SIMULATED_CONTACT_BATCH" or not approved["simulated"]:
                raise Conflict("Kontak simulasi belum diizinkan")
        elif not w.tasks(FIELD, oid):
            raise Conflict("Tidak ada penugasan lapangan")
        if not any(lots[0] in item["lot_ids"] for item in approved["items"]):
            raise Conflict("Lot di luar izin G1")
        state, order = w.store.read(oid)
        code = lots[0]
        if (state["stage"] != "WAITING_DATA" or state["task_id"] != approved["id"]
                or code not in order.candidates - order.accepted):
            raise Conflict("Di luar tugas aktif")
        plot = next(row["plot_id"] for row in order.lots if row["lot_id"] == code)
        row = dict(plot_code=plot, balasan=reply, lon="", lat="")
        if cmd.sample_pin:
            pin = next(r for r in a01.cases() if r["id"] == "R02")
            if pin["plot_code"] != plot:
                raise HTTPException(422, "Pin uji R02 hanya untuk kebun P085.")
            row.update(lon=pin["lon"], lat=pin["lat"])
        key, model = language.credentials(reply) if cmd.engine == "gemini" else ("", "")
        info = w.source.context(row)
        info.update(due_on=order.order["due_on"], target_kg=order.order["target_kg"],
                    ready_kg=order.result["available_kg"], shortage_kg=order.result["shortfall_kg"])
        self.next_turn()
        result, used = {}, {}

        def inspector(row, info, key, model, metrics):
            try:
                return language.inspect(row, info, key, model, metrics)
            finally:
                used.update(metrics)

        action = w.store.inspect(oid, uuid4().hex, row, key, model, task_id=state["task_id"],
                                 context_provider=lambda _: info, inspector=inspector, reviewed=result)
        if action is None:
            return None
        return dict(lot=code, engine=cmd.engine, model=used.get("model"), attempts=w.store.status(oid)["attempts"],
                    pin_inside=info.get("pin_dalam_poligon"), **result)

    def next_turn(self, needed=1):
        # A05 membatasi delapan panggilan. Lanjut hanya atas tindakan pengurus.
        store = self.space.store
        state = store.status(self.oid)
        if state["calls"] + needed > 8 and not state["paused"] and not state["inflight"]:
            store.resume(self.oid, state["run_id"])

    def evidence(self, lots, choice, reason):
        w, oid = self.space, self.oid
        action = w.db.get(oid)["action"]
        if not action or not lots or len(set(lots)) != len(lots):
            raise Conflict("Periksa tugas dan lot")
        state, order = w.store.read(oid)
        if state["stage"] != "WAITING_DATA" or not set(lots) <= order.candidates - order.accepted:
            raise Conflict("Di luar kasus aktif")
        proofs = self.proofs()
        if choice == "SUBMIT":
            for code in lots:
                if code in proofs and proofs[code][1] != "REJECT":
                    raise Conflict("Bukti sudah masuk")
                if action["type"] == "FIELD_TASK":
                    w.submit(FIELD, oid, state["task_id"], code)
                elif action["type"] == "SIMULATED_CONTACT_BATCH" and action["simulated"]:
                    # Balasan fixture terpisah dari API petugas. Tidak ada pesan atau lampiran asli.
                    with w.db.tx() as db:
                        db.execute("INSERT INTO proofs VALUES(?,?,?,?,'PENDING_REVIEW',NULL)",
                                   (uuid4().hex, oid, state["task_id"], code))
                else:
                    raise PermissionError()
            return
        self.next_turn(len(lots) if choice == "ACCEPT" else 0)
        for code in sorted(lots):
            if code not in proofs or proofs[code][1] != "PENDING_REVIEW":
                raise Conflict("Bukti belum masuk")
            w.review(MANAGER, oid, proofs[code][0], "ACCEPT" if choice == "ACCEPT" else "REJECT", reason)


def create_lab():
    lab = Lab()

    @asynccontextmanager
    async def lifespan(_):
        try:
            yield
        finally:
            lab.folder.cleanup()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type"], expose_headers=["X-SiapEUDR-Data"])

    @app.middleware("http")
    async def loopback(request: Request, call_next):
        origin = request.headers.get("origin")
        if (request.url.hostname != "127.0.0.1" or not request.client or request.client.host != "127.0.0.1"
                or origin not in (None, ORIGIN) or (request.method == "POST" and origin != ORIGIN)):
            return JSONResponse({"detail": "Khusus lab lokal"}, status_code=403)
        response = await call_next(request)
        response.headers["X-SiapEUDR-Data"] = "synthetic"
        response.headers["Cache-Control"] = "no-store"
        return response

    add_routes(app, lambda: lab)
    return app


def add_routes(app, current):
    """Rute yang sama untuk lab lokal (satu sesi) dan demo daring (satu sesi per pengunjung)."""
    @app.exception_handler(ValueError)
    def invalid(_, exc):
        if isinstance(exc, Conflict) or "STALE" in str(exc):
            return JSONResponse({"detail": "Keputusan berubah. Muat ulang untuk meninjau versi aktif."}, status_code=409)
        return JSONResponse({"detail": "Periksa isian dan tahap aktif."}, status_code=422)

    @app.exception_handler(PermissionError)
    def forbidden(_, exc):
        return JSONResponse({"detail": "Akses tidak tersedia pada tahap ini."}, status_code=403)

    @app.get("/lab/state")
    def state(lab: Lab = Depends(current)):
        return lab.snapshot()

    @app.post("/lab/parse")
    def parse(body: Instruction, lab: Lab = Depends(current)):
        return lab.parse(body)

    @app.post("/lab/act")
    def act(body: Command, lab: Lab = Depends(current)):
        return lab.change(body)

    @app.get("/lab/files/{oid}/{name}")
    def download(oid: str, name: Literal["kebun.geojson", "ringkasan.pdf"], lab: Lab = Depends(current)):
        with lab.lock:
            if oid != lab.oid or not lab.space.db.get(oid)["action"]:
                raise PermissionError()
            state, order = lab.space.store.read(oid)
            if state["stage"] != "PUBLISHED":
                raise PermissionError()
            data = order.download(MANAGER.role)[name]
            return Response(data, media_type="application/pdf" if name.endswith(".pdf") else "application/geo+json",
                            headers={"Content-Disposition": 'attachment; filename="sintetis-' + name + '"'})

    # Proyeksi api.local tetap hanya baca untuk /v1.
    @app.get("/v1/me")
    def profile():
        return dict(id=MANAGER.user, name="Pengurus simulasi", role=MANAGER.role,
                    cooperative_name="Koperasi Arabika Gayo", is_demo=True)

    @app.get("/v1/lots")
    def lots(lab: Lab = Depends(current)):
        with lab.lock:
            return stock(lab.space)

    @app.get("/v1/orders")
    def orders(lab: Lab = Depends(current)):
        with lab.lock:
            return [lab.space.order(lab.oid)]

    @app.get("/v1/approvals")
    def approvals(active: bool, lab: Lab = Depends(current)):
        if not active:
            raise HTTPException(422, "Hanya izin aktif.")
        with lab.lock:
            return lab.space.approvals(MANAGER)

    @app.get("/v1/plots/{plot_code}/checks")
    def plot(plot_code: str, lab: Lab = Depends(current)):
        with lab.lock:
            try:
                return lab.space.source.plot(plot_code)
            except KeyError:
                raise HTTPException(404, "Kebun tidak ditemukan.") from None

    @app.get("/v1/orders/{oid}/events")
    def events(oid: str, after_seq: int = Query(0, ge=0), lab: Lab = Depends(current)):
        with lab.lock:
            if oid != lab.oid:
                raise HTTPException(404, "Sesi lama.")
            return lab.space.trace(MANAGER, oid, after_seq)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(create_lab(), host="127.0.0.1", port=8041, proxy_headers=False, access_log=False, ws="none")

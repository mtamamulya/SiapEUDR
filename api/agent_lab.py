"""Satu sesi DE-01 lokal. Hanya alat sintetis. Jalankan sebagai python -m api.agent_lab."""
from contextlib import asynccontextmanager
from datetime import date, timedelta
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import Field

from agent import a01
from agent.a02.draft import DEMO, FIELDS, normalize
from agent.a03.service import digest
from agent.a04.service import answer
from api.agent_draft import read_instruction
from api.local import StrictInput, stock
from api.workspace import EXAMPLE, FIELD, MANAGER, Workspace, Conflict

ORIGIN = "http://127.0.0.1:3041"


class Instruction(StrictInput):
    text: str = Field(min_length=1, max_length=900)


class Command(StrictInput):
    token: str = Field(pattern="^[a-f0-9]{32}$")
    action: Literal["CONFIRM", "APPROVE", "REJECT", "REQUEST_RESERVE", "SUBMIT", "ACCEPT", "RETURN", "PREVIEW", "INSPECT"]
    reply: str = Field(default="", max_length=500)
    values: dict[str, str] | None = None
    reason: str = Field(default="", max_length=250)
    lots: list[str] = Field(default_factory=list, max_length=6)


def plan_summary(plan):
    return {k: plan[k] for k in ("strategies", "reasons", "lot_ids", "kg", "cost_idr", "farmer_count", "ready_on")}


class Lab:
    def __init__(self):
        self.lock = RLock()
        self.last = None
        self.start(EXAMPLE)

    def start(self, draft):
        # Sesi baru hanya saat lab mulai atau setelah konfirmasi draf.
        folder = TemporaryDirectory(prefix="siap-agen-")
        try:
            space = Workspace(Path(folder.name) / "lab.sqlite")
            oid = space.create(MANAGER, draft, uuid4().hex)["id"]
            space.confirm(MANAGER, oid, dict(order_id=oid, version=1, decision="CONFIRM"))
        except Exception:
            folder.cleanup()
            raise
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
                          clarification=self.clarification,
                          gate={k: gate[k] for k in ("gate", "revision", "mode") if k in gate} if gate else None,
                          action=None, proofs={}, plans=[], selected=None, package=None, delta=None,
                          available=inventory["ready"], reserve_date=None)
            if session["action"]:
                state, order = w.store.read(oid)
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

    def change(self, cmd):
        with self.lock:
            fingerprint = digest(cmd.model_dump())
            if fingerprint == self.last:
                return self.snapshot()
            if cmd.token != self.token:
                raise Conflict("Sesi berubah")
            if cmd.action == "CONFIRM":
                draft, missing = normalize(cmd.values or {})
                if missing or set(cmd.values or {}) != set(FIELDS) or draft != EXAMPLE:
                    raise HTTPException(422, "Hanya contoh DE-01 lengkap yang dapat dijalankan di lab.")
                self.start(draft)
            else:
                with self.space.db.tx():
                    self.perform(cmd)
                self.token = uuid4().hex
            self.last = fingerprint
            return self.snapshot()

    def perform(self, cmd):
        w, oid = self.space, self.oid
        gate, action, reason = w.pending(oid), cmd.action, cmd.reason.strip()
        if action in ("REJECT", "ACCEPT", "RETURN") and not reason:
            raise HTTPException(422, "Isi alasan keputusan pengurus.")
        if action == "INSPECT":
            self.inspect_location(cmd.lots, cmd.reply.strip())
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
        w.decide(MANAGER, "sim-" + gate["subject_id"], dict(body, decision=action, reason=reason), cmd.token)

    def inspect_location(self, lots, reply):
        """Latihan C03. A01 meninjau usulan lokal. Teks bebas tidak masuk jejak."""
        w, oid = self.space, self.oid
        if not w.tasks(FIELD, oid) or len(lots) != 1 or not reply:
            raise Conflict("Pilih satu lot dari tugas lapangan aktif")
        state, order = w.store.read(oid)
        code = lots[0]
        if state["stage"] != "WAITING_DATA" or code not in order.candidates - order.accepted:
            raise Conflict("Di luar tugas aktif")
        plot = next(row["plot_id"] for row in order.lots if row["lot_id"] == code)
        row = dict(plot_code=plot, balasan=reply, lon="", lat="")
        info = w.source.context(row)
        suggestion = dict(action="CLARIFY", flag_old_pin=False,
                          summary="Aturan lokal belum dapat memastikan lokasi. Minta petugas meninjau balasan.",
                          question="")
        if info["mentions_prior_point"]:
            suggestion.update(action="CONFIRM_PIN", flag_old_pin=True,
                              summary="Penanda lama disebut, tetapi lokasinya perlu dikonfirmasi.",
                              question="Apakah titik sebelumnya menunjukkan kebun tempat kopi tumbuh?")
        elif any(term in reply.lower() for term in ("sungai", "kebun", "pohon", "lokasi", "pin ")):
            suggestion.update(action="REQUEST_LOCATION", summary="Lokasi belum disertai pin atau batas kebun.",
                              question="Boleh berikan pin atau batas kebun tempat kopi tumbuh?")
        self.next_turn()
        result = a01.review(suggestion, info)
        action = w.store.inspect(oid, uuid4().hex, row, "", "lokal", task_id=state["task_id"],
                                 context_provider=lambda _: info, inspector=lambda *_: suggestion)
        if action != result["action"]:
            raise Conflict("Pemeriksaan belum selesai")
        self.clarification = dict(lot=code, **result)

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

    @app.exception_handler(ValueError)
    def invalid(_, exc):
        if isinstance(exc, Conflict) or "STALE" in str(exc):
            return JSONResponse({"detail": "Keputusan berubah. Muat ulang untuk meninjau versi aktif."}, status_code=409)
        return JSONResponse({"detail": "Periksa isian dan tahap aktif."}, status_code=422)

    @app.exception_handler(PermissionError)
    def forbidden(_, exc):
        return JSONResponse({"detail": "Akses tidak tersedia pada tahap ini."}, status_code=403)

    @app.get("/lab/state")
    def state():
        return lab.snapshot()

    @app.post("/lab/parse")
    def parse(body: Instruction):
        return read_instruction(body.text)

    @app.post("/lab/act")
    def act(body: Command):
        return lab.change(body)

    @app.get("/lab/files/{oid}/{name}")
    def download(oid: str, name: Literal["kebun.geojson", "ringkasan.pdf"]):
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
    def lots():
        with lab.lock:
            return stock(lab.space)

    @app.get("/v1/orders")
    def orders():
        with lab.lock:
            return [lab.space.order(lab.oid)]

    @app.get("/v1/approvals")
    def approvals(active: bool):
        if not active:
            raise HTTPException(422, "Hanya izin aktif.")
        with lab.lock:
            return lab.space.approvals(MANAGER)

    @app.get("/v1/plots/{plot_code}/checks")
    def plot(plot_code: str):
        with lab.lock:
            try:
                return lab.space.source.plot(plot_code)
            except KeyError:
                raise HTTPException(404, "Kebun tidak ditemukan.") from None

    @app.get("/v1/orders/{oid}/events")
    def events(oid: str, after_seq: int = Query(0, ge=0)):
        with lab.lock:
            if oid != lab.oid:
                raise HTTPException(404, "Sesi lama.")
            return lab.space.trace(MANAGER, oid, after_seq)

    return app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(create_lab(), host="127.0.0.1", port=8041, proxy_headers=False, access_log=False, ws="none")

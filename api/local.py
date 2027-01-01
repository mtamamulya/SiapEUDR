"""FastAPI khusus laboratorium lokal. Profil diikat oleh penguji, tanpa login produksi."""
from typing import Annotated, Literal
from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from api.inventory import inventory
from api.workspace import MANAGER, FIELD, EXAMPLE, Conflict, require_manager

Key = Annotated[str, Header(alias="Idempotency-Key", min_length=1)]


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Draft(StrictInput):
    buyer_alias: str
    country: str
    commodity: str
    grade: str
    target_kg: int = Field(gt=0)
    budget_idr: int = Field(gt=0)
    start_on: str
    due_on: str
    priority: Literal["FAST","BALANCED","INCLUSIVE"]


class Decision(StrictInput):
    decision: Literal["APPROVE","REJECT"]
    order_version: int = Field(gt=0)
    subject_id: str
    revision: int = Field(gt=0)
    reason: str = Field(max_length=250)


def stock(space):
    with space.db.tx() as db:
        # Simulasi DE-01 saja. Semua pesanan berbagi profil dan stok yang sama.
        _, lots = space.source.read(dict(order_id="sintetis",version=1,draft=EXAMPLE))
        accepted = {r[0] for r in db.execute("SELECT lot FROM proofs WHERE status='ACCEPT'")}
        waiting = {r[0] for r in db.execute("SELECT lot FROM proofs WHERE status='PENDING_REVIEW'")}
        locked = {r[0] for r in db.execute("SELECT lot FROM claims")}
        for row in lots:
            if row["lot_id"] in accepted:
                row["evidence_state"]="COMPLETE"
        result = inventory(lots,locked)
        for lot in result["items"]:
            if lot["group"]=="missing" and lot["lot_code"] in waiting:
                lot["evidence_status"]="PENDING_REVIEW"
        return result


def create_app(space, actor=MANAGER, *, writes=False, origin=None):
    """Hanya server uji. Aksi tulis diaktifkan eksplisit oleh pengujian terisolasi."""
    app = FastAPI(title="SiapEUDR · data sintetis · laboratorium",
                  description="Subset PRD v1.3 dan klien C02. Tidak untuk produksi.",
                  version="0.1.0",docs_url=None,redoc_url=None)
    if origin:
        if origin != "http://127.0.0.1:3033":
            raise ValueError("Origin harus halaman uji lokal")
        app.add_middleware(CORSMiddleware,allow_origins=[origin],allow_methods=["GET"],
                           expose_headers=["X-SiapEUDR-Data"])

    @app.middleware("http")
    async def local_only(request:Request, call_next):
        host = request.url.hostname
        if host not in ("127.0.0.1","testserver") or request.client is None or request.client.host not in ("127.0.0.1","testclient"):
            return JSONResponse({"detail":"Khusus loopback"},status_code=403)
        if request.headers.get("origin") not in (None,origin):
            return JSONResponse({"detail":"Origin tidak diizinkan"},status_code=403)
        if request.method not in ("GET","HEAD","OPTIONS") and (not writes or "origin" in request.headers):
            return JSONResponse({"detail":"Hanya baca"},status_code=403)
        response = await call_next(request)
        response.headers["X-SiapEUDR-Data"]="synthetic"
        response.headers["Cache-Control"]="no-store"
        return response

    @app.exception_handler(PermissionError)
    async def forbidden(request, exc):
        return JSONResponse({"detail":"Peran atau ruang simulasi tidak cocok"},status_code=403)

    @app.exception_handler(KeyError)
    async def missing(request, exc):
        return JSONResponse({"detail":"Data simulasi tidak ditemukan"},status_code=404)

    @app.exception_handler(ValueError)
    async def invalid(request, exc):
        if isinstance(exc,Conflict) or "STALE" in str(exc):
            return JSONResponse({"code":"STALE_PLAN","message":"Versi atau izin berubah. Periksa ulang."},status_code=409)
        return JSONResponse({"detail":"Masukan di luar contoh sintetis yang didukung"},status_code=422)

    @app.get("/v1/me")
    def profile():
        if actor != FIELD:
            require_manager(actor)
        return dict(id=actor.user,name="Pengguna simulasi",role=actor.role,
                    cooperative_name="Koperasi Gayo sintetis",is_demo=True)

    @app.get("/v1/lots")
    def lots():
        require_manager(actor)
        return stock(space)

    @app.get("/v1/plots/{plot_code}/checks")
    def plot(plot_code:str):
        require_manager(actor)
        return space.source.plot(plot_code)

    @app.get("/v1/orders")
    def orders():
        require_manager(actor)
        with space.db.tx() as db:
            return [space.order(row[0]) for row in db.execute("SELECT id FROM drafts ORDER BY rowid DESC")]

    @app.get("/v1/orders/{oid}")
    def order(oid:str):
        require_manager(actor)
        return space.order(oid)

    @app.get("/v1/orders/{oid}/events")
    def events(oid:str, after_seq:Annotated[int, Query(ge=0)]=0):
        return space.trace(actor,oid,after_seq)

    @app.get("/v1/approvals")
    def approvals(active:bool):
        if not active:
            raise HTTPException(422, "Uji ini hanya membaca izin aktif.")
        return space.approvals(actor)

    if writes:
        @app.post("/v1/orders")
        def create_order(body:Draft, key:Key):
            return space.create(actor,body.model_dump(),key)

        @app.post("/v1/approvals/{aid}/decision",status_code=204,response_class=Response)
        def approve(aid:str, body:Decision, key:Key):
            space.decide(actor,aid,body.model_dump(),key)
            return Response(status_code=204)
    return app

"""Demo daring DE-01. Satu lab sintetis sementara per pengunjung, tanpa login.

python -m api.online melayani web statis (web/dist) dan API dari origin yang sama."""
from collections import OrderedDict
from contextlib import asynccontextmanager
from datetime import UTC, datetime
import os
from pathlib import Path
import re
from secrets import token_hex
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StaticError
from starlette.staticfiles import StaticFiles

from api.agent_lab import READ_REPLY, Lab, add_routes

COOKIE = "siapeudr_demo"
SESSION = re.compile("[a-f0-9]{32}")
WEB = Path(__file__).resolve().parents[1] / "web" / "dist"
MAX_BODY = 16_384
PLAN_COST = 4  # satu rencana biasanya empat langkah, masing-masing satu permintaan


class Budget:
    """Batas permintaan Gemini. Satu permintaan dapat memakai sampai tiga percobaan ke Google."""
    def __init__(self, per_session, per_day, today=lambda: datetime.now(UTC).date()):
        self.per_session, self.per_day, self.today = per_session, per_day, today
        self.lock, self.day, self.used = Lock(), None, 0

    def take(self, lab, cost=1):
        with self.lock:
            if self.day != self.today():
                self.day, self.used = self.today(), 0
            if lab.asked + cost > self.per_session or self.used + cost > self.per_day:
                raise HTTPException(429, "Kuota Gemini demo habis. Lanjutkan dengan aturan lokal.")
            lab.asked += cost
            self.used += cost


class VisitorLab(Lab):
    def __init__(self, budget):
        self.budget, self.asked = budget, 0
        super().__init__()

    def parse(self, body):
        if body.engine == "gemini":
            self.budget.take(self)
        return super().parse(body)

    def change(self, cmd):
        if cmd.engine == "gemini" and cmd.action in READ_REPLY:
            self.budget.take(self)
        return super().change(cmd)

    def charge(self):
        self.budget.take(self, PLAN_COST)


class Seat:
    def __init__(self):
        self.lock, self.lab, self.seen = Lock(), None, 0


class Visitors:
    """Sesi dalam memori. Yang paling lama menganggur dilepas saat penuh atau kedaluwarsa."""
    def __init__(self, budget, limit, ttl, clock=monotonic):
        self.budget, self.limit, self.ttl, self.clock = budget, limit, ttl, clock
        self.lock, self.seats = Lock(), OrderedDict()

    def get(self, sid):
        now, gone = self.clock(), []
        with self.lock:
            seat = self.seats.pop(sid, None)
            if seat and now - seat.seen > self.ttl:
                gone.append(seat)
                seat = None
            while self.seats:
                oldest = next(iter(self.seats.values()))
                if now - oldest.seen <= self.ttl and len(self.seats) < self.limit:
                    break
                gone.append(self.seats.popitem(last=False)[1])
            seat = seat or Seat()
            seat.seen = now
            self.seats[sid] = seat
        for old in gone:
            self.drop(old)
        with seat.lock:
            if seat.lab is None:
                seat.lab = VisitorLab(self.budget)
            return seat.lab

    @staticmethod
    def drop(seat):
        with seat.lock:
            if seat.lab:
                with seat.lab.lock:
                    try:
                        seat.lab.folder.cleanup()
                    except OSError:
                        pass  # berkas sementara dibersihkan saat proses berakhir

    def close(self):
        with self.lock:
            seats, self.seats = list(self.seats.values()), OrderedDict()
        for seat in seats:
            self.drop(seat)


class Pages(StaticFiles):
    """Ekspor Next menaruh /agen di agen.html."""
    async def get_response(self, path, scope):
        path = "index.html" if path == "." else path
        # Ekspor di Windows menyimpan __next.a.b.txt sebagai __next.a/b.txt.
        nested = re.sub(r"(__next\.)(.+)(\.txt)$", lambda m: m[1] + m[2].replace(".", "/") + m[3], path)
        for name in dict.fromkeys((path, path + ".html", nested)):
            try:
                return await super().get_response(name, scope)
            except StaticError as exc:
                if exc.status_code != 404:
                    raise
        response = await super().get_response("404.html", scope)
        response.status_code = 404
        return response


def number(name, default):
    return int(os.getenv(name) or default)


def create_online(web=WEB, visitors=None):
    visitors = visitors or Visitors(
        Budget(number("SIAPEUDR_GEMINI_PER_SESSION", 30), number("SIAPEUDR_GEMINI_PER_DAY", 300)),
        number("SIAPEUDR_SESSIONS", 200), number("SIAPEUDR_SESSION_MINUTES", 120) * 60)

    @asynccontextmanager
    async def lifespan(_):
        try:
            yield
        finally:
            visitors.close()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

    def current(request: Request):
        sid = request.cookies.get(COOKIE, "")
        if not SESSION.fullmatch(sid):
            raise HTTPException(401, "Sesi demo belum dimulai. Izinkan cookie lalu muat ulang halaman.")
        return visitors.get(sid)

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        api = request.url.path.startswith(("/lab/", "/v1/"))
        if request.method == "POST":
            origin, size = request.headers.get("origin"), request.headers.get("content-length", "")
            if not origin or urlsplit(origin).netloc != request.headers.get("host"):
                return JSONResponse({"detail": "Kirim dari halaman demo."}, status_code=403)
            if not size.isdecimal() or int(size) > MAX_BODY:
                return JSONResponse({"detail": "Masukan terlalu besar."}, status_code=413)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if api:
            response.headers["X-SiapEUDR-Data"] = "synthetic"
            response.headers["Cache-Control"] = "no-store"
        elif request.url.path.startswith("/_next/static/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif response.headers.get("content-type", "").startswith("text/html"):
            # Halaman memberi identitas sesi. Lab baru dibuat saat API pertama dipanggil.
            response.headers["Cache-Control"] = "no-store"
            if not SESSION.fullmatch(request.cookies.get(COOKIE, "")):
                secure = "https" in (request.url.scheme, request.headers.get("x-forwarded-proto"))
                response.set_cookie(COOKIE, token_hex(16), httponly=True, samesite="lax", secure=secure)
        return response

    @app.get("/healthz")
    def health():
        return {"status": "ok"}

    add_routes(app, current)
    app.mount("/", Pages(directory=web))
    return app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(create_online(), host=os.getenv("HOST", "0.0.0.0"), port=number("PORT", 8080),
                proxy_headers=False, access_log=False, ws="none")

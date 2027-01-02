"""Demo daring DE-01. Satu lab sintetis sementara per akun atau pengunjung demo.

python -m api.online melayani web statis (web/dist) dan API dari origin yang sama."""
from collections import OrderedDict
from contextlib import asynccontextmanager, closing
from datetime import UTC, datetime
import logging
import os
from pathlib import Path
from queue import Empty, SimpleQueue
import re
import sqlite3
from tempfile import TemporaryDirectory
from threading import Lock, Thread
from time import monotonic
from urllib.parse import urlsplit
from zlib import compress, decompress

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StaticError
from starlette.staticfiles import StaticFiles

from api.accounts import Accounts, add_accounts
from api.agent_lab import READ_REPLY, Lab, add_routes
from api.store import StoreOffline, open_store
from api.workspace import Workspace

COOKIE = "siapeudr_demo"
SESSION = re.compile("[a-f0-9]{32}")
WEB = Path(__file__).resolve().parents[1] / "web" / "dist"
MAX_BODY = 16_384
log = logging.getLogger("uvicorn.error")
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

    def left(self, lab):
        """Sisa yang benar-benar bisa dipakai sesi ini, termasuk batas harian seluruh demo."""
        with self.lock:
            used = self.used if self.day == self.today() else 0
            return max(0, min(self.per_session - lab.asked, self.per_day - used))


class VisitorLab(Lab):
    """Lab satu pengunjung. `save` dipasang untuk akun agar progresnya ikut tersimpan."""
    def __init__(self, budget, kept=None):
        self.budget, self.asked, self.kept, self.save = budget, 0, kept, None
        self.saving = Lock()
        super().__init__()

    def start(self, draft, ask=None):
        kept, self.kept = self.kept, None
        if kept:
            folder = TemporaryDirectory(prefix="siap-agen-")
            try:
                path = Path(folder.name) / "lab.sqlite"
                path.write_bytes(decompress(kept["body"]))
                self.install((folder, Workspace(path), kept["order_id"]))
                self.snapshot()
                return
            except Exception:  # simpanan dari versi lama tidak menghalangi pengguna memulai lagi
                log.warning("Progres tersimpan tidak cocok lagi. Simulasi dimulai dari awal.")
                vars(self).pop("folder", None)
                folder.cleanup()
        super().start(draft, ask)

    def store(self):
        if not self.save:
            return
        with self.saving:  # urutan simpanan mengikuti urutan keputusan
            with self.lock, closing(sqlite3.connect(self.space.db.path)) as db:
                order, body = self.oid, compress(db.serialize())
            try:
                self.save(order, body)
            except StoreOffline:
                pass  # keputusan sudah berlaku di lab, simpanan menyusul pada perubahan berikutnya

    def parse(self, body):
        if body.engine == "gemini":
            self.budget.take(self)
        return super().parse(body)

    def change(self, cmd):
        if cmd.engine == "gemini" and cmd.action in READ_REPLY:
            self.budget.take(self)
        before = self.token
        result = super().change(cmd)
        if self.token != before:
            self.store()
        return result

    def charge(self):
        self.budget.take(self, PLAN_COST)


class Seat:
    def __init__(self):
        self.lock, self.lab, self.seen, self.asked = Lock(), None, 0, 0


class Visitors:
    """Sesi dalam memori. Yang paling lama menganggur dilepas saat penuh atau kedaluwarsa."""
    def __init__(self, budget, limit, ttl, clock=monotonic):
        self.budget, self.limit, self.ttl, self.clock = budget, limit, ttl, clock
        self.lock, self.seats = Lock(), OrderedDict()
        self.spare, self.ahead = SimpleQueue(), False

    def prepare(self):
        """Siapkan satu lab lebih dulu supaya pengunjung berikutnya tidak menunggu penyusunannya."""
        if self.ahead and self.spare.empty():
            try:
                self.spare.put(VisitorLab(self.budget))
            except Exception:
                log.exception("Lab cadangan gagal disiapkan")

    def fresh(self):
        try:
            lab = self.spare.get_nowait()
        except Empty:
            return VisitorLab(self.budget)
        Thread(target=self.prepare, daemon=True).start()
        return lab

    def get(self, sid, work=None, save=None):
        """`work` membaca progres tersimpan dan `save` menuliskannya. Keduanya hanya ada untuk akun."""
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
                kept = work() if work else None
                lab = VisitorLab(self.budget, kept) if kept else self.fresh()
                lab.asked, lab.save = seat.asked, save
                seat.lab = lab
            return seat.lab

    def reset(self, sid):
        """Mulai simulasi dari awal. Kuota Gemini yang sudah terpakai tetap dihitung."""
        with self.lock:
            old = self.seats.pop(sid, None)
            if old and old.lab:
                seat = Seat()
                seat.seen, seat.asked = self.clock(), old.lab.asked
                self.seats[sid] = seat
        if old:
            self.drop(old)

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
            seats, self.seats, self.ahead = list(self.seats.values()), OrderedDict(), False
        while not self.spare.empty():
            self.spare.get().folder.cleanup()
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


def create_online(web=WEB, visitors=None, accounts=None, ahead=False):
    visitors = visitors or Visitors(
        Budget(number("SIAPEUDR_GEMINI_PER_SESSION", 30), number("SIAPEUDR_GEMINI_PER_DAY", 300)),
        number("SIAPEUDR_SESSIONS", 200), number("SIAPEUDR_SESSION_MINUTES", 120) * 60)

    accounts = accounts or Accounts(open_store(os.getenv("SUPABASE_DB_URL", "").strip()))

    @asynccontextmanager
    async def lifespan(_):
        if ahead:
            visitors.ahead = True
            Thread(target=visitors.prepare, daemon=True).start()
        try:
            yield
        finally:
            visitors.close()
            accounts.store.close()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        api = request.url.path.startswith(("/lab/", "/v1/", "/auth/"))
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
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/healthz")
    def health():
        return {"status": "ok"}

    # Rute akun didaftarkan lebih dulu agar /v1/me menampilkan orang yang masuk.
    add_routes(app, add_accounts(app, accounts, visitors, COOKIE, SESSION))
    app.mount("/", Pages(directory=web))
    return app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(create_online(ahead=True), host=os.getenv("HOST", "0.0.0.0"), port=number("PORT", 8080),
                proxy_headers=False, access_log=False, ws="none")

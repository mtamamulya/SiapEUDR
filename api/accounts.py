"""Akun pengurus untuk demo daring. Data kerja tetap simulasi.

Tanpa SUPABASE_DB_URL, akun hanya hidup selama server menyala. Dengan alamat Supabase,
akun, sesi, dan progres simulasi bertahan saat server tidur atau dipasang ulang."""
from collections import OrderedDict, deque
from datetime import timedelta
from functools import partial
from hashlib import sha256
from secrets import token_hex, token_urlsafe
from threading import Lock
from time import monotonic
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pwdlib import PasswordHash
from pydantic import StringConstraints

from api.local import StrictInput
from api.store import StoreOffline, now
from api.workspace import MANAGER

COOKIE = "siapeudr_akun"
DAYS = 14
Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[A-Za-z0-9_.-]{3,32}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60, pattern=r"^[^\x00-\x1f<>]+$")]
NewPassword = Annotated[str, StringConstraints(min_length=10, max_length=128)]
Password = Annotated[str, StringConstraints(min_length=1, max_length=128)]


class Login(StrictInput):
    username: Username
    password: Password


class Register(StrictInput):
    username: Username
    password: NewPassword
    name: Name
    cooperative: Name


class Profile(StrictInput):
    name: Name
    cooperative: Name


class ChangePassword(StrictInput):
    password: Password
    new_password: NewPassword


class Confirm(StrictInput):
    password: Password


class Attempts:
    """Batas percobaan per kunci dalam jendela waktu."""
    def __init__(self, limit, seconds, clock=monotonic):
        self.limit, self.seconds, self.clock, self.lock, self.seen = limit, seconds, clock, Lock(), OrderedDict()

    def _recent(self, key):
        row, edge = self.seen.setdefault(key, deque()), self.clock() - self.seconds
        while row and row[0] <= edge:
            row.popleft()
        self.seen.move_to_end(key)
        while len(self.seen) > 2000:
            self.seen.popitem(last=False)
        return row

    def check(self, key):
        with self.lock:
            if len(self._recent(key)) >= self.limit:
                raise HTTPException(429, "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.")

    def add(self, key):
        with self.lock:
            self._recent(key).append(self.clock())

    def clear(self, key):
        with self.lock:
            self.seen.pop(key, None)


class Accounts:
    def __init__(self, store, clock=monotonic):
        self.store, self.clock = store, clock
        self.passwords, self.hashing = PasswordHash.recommended(), Lock()
        self.dummy = self.passwords.hash(token_urlsafe(24))
        self.failed, self.created = Attempts(6, 300, clock), Attempts(40, 3600, clock)
        self.cache, self.lock = OrderedDict(), Lock()

    # Argon2 memakai banyak memori. Satu per satu agar paket kecil tidak kehabisan.
    def hash(self, password):
        with self.hashing:
            return self.passwords.hash(password)

    def verify(self, username, password):
        self.failed.check(username)
        user = self.store.user(username)
        with self.hashing:
            valid = self.passwords.verify(password, user["password_hash"] if user else self.dummy)
        if not user or not valid:
            self.failed.add(username)
            raise HTTPException(401, "Nama pengguna atau kata sandi tidak cocok.")
        self.failed.clear(username)
        return user

    def register(self, data):
        self.created.check("semua")
        user = dict(username=data.username, id=token_hex(12), name=data.name, cooperative=data.cooperative,
                    password_hash=self.hash(data.password), created_at=now())
        if not self.store.add_user(user):
            raise HTTPException(409, "Nama pengguna sudah dipakai. Pilih nama lain.")
        self.created.add("semua")
        return user

    def open(self, username):
        token = token_urlsafe(32)
        self.store.add_session(self.digest(token), username, now() + timedelta(days=DAYS))
        return token

    @staticmethod
    def digest(token):
        return sha256(token.encode()).hexdigest()

    def who(self, token):
        """Akun pemilik cookie. Hasil disimpan semenit agar tiap permintaan tidak membuka basis data."""
        if not token or len(token) > 100:
            return None
        digest = self.digest(token)
        with self.lock:
            kept = self.cache.get(digest)
            if kept and kept[0] > self.clock():
                return kept[1]
        user = self.store.owner(digest)
        if user:
            with self.lock:
                self.cache[digest] = (self.clock() + 60, user)
                while len(self.cache) > 500:
                    self.cache.popitem(last=False)
        return user

    def forget(self):
        with self.lock:
            self.cache.clear()


def secure(request):
    return "https" in (request.url.scheme, request.headers.get("x-forwarded-proto"))


def add_accounts(app, accounts, visitors, demo_cookie, demo_pattern):
    """Masuk, daftar, demo sekali klik, profil, dan keluar. Mengembalikan pencari lab aktif."""
    def set_cookie(request, response, name, value, age=None):
        response.set_cookie(name, value, max_age=age, httponly=True, samesite="lax", secure=secure(request), path="/")

    def signed(request: Request):
        user = accounts.who(request.cookies.get(COOKIE))
        if not user:
            raise HTTPException(401, "Masuk dulu untuk membuka akun.")
        return user

    def identity(request):
        """(kunci lab, akun). Akun didahulukan. Cookie akun yang kedaluwarsa tidak jatuh ke demo."""
        if request.cookies.get(COOKIE):
            user = accounts.who(request.cookies[COOKIE])
            return ("akun:" + user["id"], user) if user else (None, None)
        sid = request.cookies.get(demo_cookie, "")
        return (sid, None) if demo_pattern.fullmatch(sid) else (None, None)

    def current(request: Request):
        key, user = identity(request)
        if not key:
            raise HTTPException(401, "Sesi belum dimulai. Masuk atau buka demo.")
        if not user:
            return visitors.get(key)
        store, account = accounts.store, user["id"]
        return visitors.get(key, lambda: store.work(account), partial(store.save_work, account))

    def start(request, response, user):
        if request.cookies.get(COOKIE):
            accounts.store.end(accounts.digest(request.cookies[COOKIE]))
        accounts.forget()
        set_cookie(request, response, COOKIE, accounts.open(user["username"]), DAYS * 86400)
        response.delete_cookie(demo_cookie, path="/")
        return view(user)

    def view(user=None):
        base = dict(role=MANAGER.role, is_demo=True)
        if not user:
            return dict(base, id=MANAGER.user, name="Pengurus Simulasi", cooperative_name="Koperasi Arabika Gayo",
                        username=None, account=False)
        return dict(base, id=user["id"], name=user["name"], cooperative_name=user["cooperative"],
                    username=user["username"], account=True)

    @app.exception_handler(StoreOffline)
    def offline(_, exc):
        return JSONResponse({"detail": "Penyimpanan akun belum tersambung. Demo tanpa akun tetap bisa dibuka."}, status_code=503)

    @app.get("/v1/me")
    def me(request: Request):
        key, user = identity(request)
        if not key:
            raise HTTPException(401, "Sesi belum dimulai. Masuk atau buka demo.")
        return view(user)

    @app.get("/auth/info")
    def info():
        return dict(persistent=accounts.store.persistent)

    @app.get("/auth/sesi")
    def session(request: Request):
        """Isi halaman Akun yang tidak ada di /v1/me."""
        lab, user = current(request), identity(request)[1]
        return dict(persistent=accounts.store.persistent, joined_at=user["created_at"].isoformat() if user else None,
                    quota=dict(left=visitors.budget.left(lab), limit=visitors.budget.per_session))

    @app.post("/auth/demo")
    def demo(request: Request, response: Response):
        if not demo_pattern.fullmatch(request.cookies.get(demo_cookie, "")):
            set_cookie(request, response, demo_cookie, token_hex(16))
        if request.cookies.get(COOKIE):
            accounts.store.end(accounts.digest(request.cookies[COOKIE]))
            accounts.forget()
            response.delete_cookie(COOKIE, path="/")
        return view()

    @app.post("/auth/daftar")
    def register(body: Register, request: Request, response: Response):
        return start(request, response, accounts.register(body))

    @app.post("/auth/masuk")
    def login(body: Login, request: Request, response: Response):
        return start(request, response, accounts.verify(body.username, body.password))

    @app.post("/auth/keluar", status_code=204)
    def logout(request: Request):
        # Cookie dihapus walau basis data sedang putus.
        response = Response(status_code=204)
        response.delete_cookie(COOKIE, path="/")
        response.delete_cookie(demo_cookie, path="/")
        if request.cookies.get(COOKIE):
            accounts.forget()
            try:
                accounts.store.end(accounts.digest(request.cookies[COOKIE]))
            except StoreOffline:
                pass
        return response

    @app.post("/auth/profil")
    def profile(body: Profile, user: dict = Depends(signed)):
        accounts.store.profile(user["username"], body.name, body.cooperative)
        accounts.forget()
        return view(dict(user, name=body.name, cooperative=body.cooperative))

    @app.post("/auth/sandi")
    def password(body: ChangePassword, request: Request, response: Response, user: dict = Depends(signed)):
        accounts.verify(user["username"], body.password)
        accounts.store.password(user["username"], accounts.hash(body.new_password))  # perangkat lain harus masuk lagi
        return start(request, response, user)

    @app.post("/auth/hapus", status_code=204)
    def delete(body: Confirm, user: dict = Depends(signed)):
        accounts.verify(user["username"], body.password)
        accounts.store.remove(user["username"])
        accounts.forget()
        visitors.reset("akun:" + user["id"])
        response = Response(status_code=204)
        response.delete_cookie(COOKIE, path="/")
        return response

    @app.post("/auth/ulang", status_code=204)
    def restart(request: Request):
        """Kembalikan pesanan simulasi pengunjung ini ke keadaan awal. Kuota Gemini tidak ikut kembali."""
        key, user = identity(request)
        if not key:
            raise HTTPException(401, "Sesi belum dimulai. Masuk atau buka demo.")
        if user:
            accounts.store.drop_work(user["id"])
        visitors.reset(key)
        return Response(status_code=204)

    return current

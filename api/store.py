"""Penyimpanan akun, sesi masuk, dan progres simulasi tiap akun.

MemoryStore hidup selama server menyala. SupabaseStore memakai PostgreSQL di Supabase."""
from collections import OrderedDict
from contextlib import contextmanager
from datetime import UTC, datetime
import logging
from pathlib import Path
from threading import Lock

from fastapi import HTTPException
import psycopg
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolTimeout

MIGRATIONS = Path(__file__).resolve().parents[1] / "supabase" / "migrations"
LOCAL = ("localhost", "127.0.0.1", "::1")
log = logging.getLogger("uvicorn.error")


class StoreOffline(Exception):
    """Basis data tidak dapat dipakai. Pesannya tidak memuat alamat atau kata sandi."""


def now():
    return datetime.now(UTC)


class MemoryStore:
    persistent = False

    def __init__(self, limit=500):
        self.lock, self.limit = Lock(), limit
        self.users, self.sessions, self.works = {}, OrderedDict(), {}

    def add_user(self, user):
        with self.lock:
            if user["username"] in self.users:
                return False
            if len(self.users) >= self.limit:
                raise HTTPException(503, "Pendaftaran sedang penuh. Gunakan demo tanpa akun.")
            self.users[user["username"]] = dict(user)
            return True

    def user(self, username):
        with self.lock:
            found = self.users.get(username)
            return dict(found) if found else None

    def profile(self, username, name, cooperative):
        with self.lock:
            if username in self.users:
                self.users[username].update(name=name, cooperative=cooperative)

    def password(self, username, password_hash):
        """Ganti kata sandi dan akhiri semua sesi, termasuk di perangkat lain."""
        with self.lock:
            if username in self.users:
                self.users[username]["password_hash"] = password_hash
            self._drop(username)

    def remove(self, username):
        with self.lock:
            user = self.users.pop(username, None)
            if user:
                self.works.pop(user["id"], None)
            self._drop(username)

    def _drop(self, username):
        for key in [k for k, v in self.sessions.items() if v["username"] == username]:
            del self.sessions[key]

    def add_session(self, digest, username, until):
        with self.lock:
            self.sessions[digest] = dict(username=username, until=until)
            while len(self.sessions) > self.limit * 4:
                self.sessions.popitem(last=False)

    def owner(self, digest):
        with self.lock:
            found = self.sessions.get(digest)
            user = self.users.get(found["username"]) if found and found["until"] > now() else None
            return dict(user) if user else None

    def end(self, digest):
        with self.lock:
            self.sessions.pop(digest, None)

    def save_work(self, account, order, body):
        with self.lock:
            if any(user["id"] == account for user in self.users.values()):
                self.works[account] = dict(order_id=order, body=body)

    def work(self, account):
        with self.lock:
            return self.works.get(account)

    def drop_work(self, account):
        with self.lock:
            self.works.pop(account, None)

    def close(self):
        pass


class SupabaseStore:
    persistent = True

    def __init__(self, url, timeout=6):
        self.ready, self.lock, self.pool = False, Lock(), None
        try:
            host = conninfo_to_dict(url).get("host") or ""
            extra = {} if host in LOCAL or host.startswith("/") or "sslmode" in url else {"sslmode": "require"}
            # Koneksi dibuka saat pertama dipakai agar server tetap menyala ketika basis data putus.
            # prepare_threshold=None membuat alamat pooler mode transaksi (port 6543) juga berfungsi.
            self.pool = ConnectionPool(
                make_conninfo(url, connect_timeout=timeout, application_name="siapeudr", **extra),
                min_size=0, max_size=4, timeout=timeout, max_idle=120, open=False, check=ConnectionPool.check_connection,
                kwargs=dict(autocommit=True, prepare_threshold=None, row_factory=dict_row))
        except psycopg.Error:
            log.error("SUPABASE_DB_URL tidak dapat dibaca. Periksa formatnya dan karakter khusus pada kata sandi.")

    @contextmanager
    def connection(self):
        if not self.pool:
            raise StoreOffline
        try:
            with self.lock:
                if self.pool.closed:
                    self.pool.open()
            with self.pool.connection() as db:
                self.migrate(db)
                yield db
        except (psycopg.Error, PoolTimeout) as exc:
            # Jenis galat saja. Teks galat dapat memuat alamat basis data.
            log.error("Supabase tidak dapat dipakai (%s %s).", type(exc).__name__, getattr(exc, "sqlstate", None) or "")
            raise StoreOffline from None

    def migrate(self, db):
        with self.lock:
            if self.ready:
                return
            with db.transaction():
                db.execute("select pg_advisory_xact_lock(20270102)")
                for path in sorted(MIGRATIONS.glob("*.sql")):
                    db.execute(path.read_text(encoding="utf-8"))
            self.ready = True

    def run(self, sql, *values):
        with self.connection() as db:
            done = db.execute(sql, values)
            return done.fetchone() if done.description else None

    def add_user(self, user):
        return bool(self.run(
            """insert into siapeudr.accounts (username, id, name, cooperative, password_hash, created_at)
               values (%s, %s, %s, %s, %s, %s) on conflict (username) do nothing returning username""",
            *(user[k] for k in ("username", "id", "name", "cooperative", "password_hash", "created_at"))))

    def user(self, username):
        return self.run("select * from siapeudr.accounts where username = %s", username)

    def profile(self, username, name, cooperative):
        self.run("update siapeudr.accounts set name = %s, cooperative = %s where username = %s", name, cooperative, username)

    def password(self, username, password_hash):
        """Ganti kata sandi dan akhiri semua sesi, termasuk di perangkat lain."""
        with self.connection() as db, db.transaction():
            db.execute("update siapeudr.accounts set password_hash = %s where username = %s", (password_hash, username))
            db.execute("delete from siapeudr.sessions where username = %s", (username,))

    def remove(self, username):
        self.run("delete from siapeudr.accounts where username = %s", username)

    def add_session(self, digest, username, until):
        with self.connection() as db, db.transaction():
            db.execute("delete from siapeudr.sessions where until < now()")
            db.execute("insert into siapeudr.sessions (digest, username, until) values (%s, %s, %s)", (digest, username, until))

    def owner(self, digest):
        return self.run("""select a.* from siapeudr.sessions s join siapeudr.accounts a using (username)
                           where s.digest = %s and s.until > now()""", digest)

    def end(self, digest):
        self.run("delete from siapeudr.sessions where digest = %s", digest)

    def save_work(self, account, order, body):
        self.run("""insert into siapeudr.work (account_id, order_id, body)
                    select id, %s, %s from siapeudr.accounts where id = %s
                    on conflict (account_id) do update set order_id = excluded.order_id, body = excluded.body,
                        updated_at = now()""", order, body, account)

    def work(self, account):
        return self.run("select order_id, body from siapeudr.work where account_id = %s", account)

    def drop_work(self, account):
        self.run("delete from siapeudr.work where account_id = %s", account)

    def close(self):
        if self.pool:
            self.pool.close()


def open_store(url):
    return SupabaseStore(url) if url else MemoryStore()

"""Uji akun demo daring: daftar, masuk, pemisahan data, batas percobaan, dan penyimpanan."""
from datetime import timedelta
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

import httpx

from api.accounts import COOKIE, Accounts
from api.online import Budget, Visitors, create_online
from api.store import MemoryStore, StoreOffline, SupabaseStore, now
from qa.lab_walkthrough import temporary_api

SANDI = "kopi-gayo-uji-01"


class AccountsTest(unittest.TestCase):
    def setUp(self):
        self.web = web = Path(self.enterContext(TemporaryDirectory()))
        for name in ("index", "404"):
            (web / (name + ".html")).write_text(name, encoding="utf-8")
        self.now = 0
        self.store = MemoryStore()
        self.visitors = Visitors(Budget(2, 9), 9, 600, lambda: self.now)
        app = create_online(web, self.visitors, Accounts(self.store, lambda: self.now))
        self.url = f"http://127.0.0.1:{self.enterContext(temporary_api(app))}"

    def client(self):
        return self.enterContext(httpx.Client(base_url=self.url, trust_env=False, timeout=30, headers={"Origin": self.url}))

    def register(self, username="ama.uji", **change):
        c = self.client()
        body = dict(username=username, password=SANDI, name="Ama Uji", cooperative="Koperasi Uji") | change
        return c, c.post("/auth/daftar", json=body)

    def test_register_login_and_separate_work(self):
        a, r = self.register("Ama.Uji")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertNotIn("password", r.text)
        for flag in ("HttpOnly", "SameSite=lax"):
            self.assertIn(flag, r.headers["set-cookie"])
        me = a.get("/v1/me").json()
        self.assertEqual((me["name"], me["cooperative_name"], me["username"], me["account"]),
                         ("Ama Uji", "Koperasi Uji", "ama.uji", True))
        state = a.get("/lab/state").json()
        self.assertEqual(a.post("/lab/act", json=dict(action="APPROVE", token=state["token"])).status_code, 200)
        changed = a.get("/lab/state").json()["token"]
        # Akun yang sama dari perangkat lain melihat pekerjaan yang sama, akun lain tidak.
        b = self.client()
        self.assertEqual(b.post("/auth/masuk", json=dict(username="ama.uji", password=SANDI)).status_code, 200)
        self.assertEqual(b.get("/lab/state").json()["token"], changed)
        other, _ = self.register("lain")
        self.assertNotEqual(other.get("/lab/state").json()["token"], changed)
        self.assertEqual(self.register("ama.uji")[1].status_code, 409)
        self.assertNotIn(SANDI, str(self.store.users))

    def test_session_details(self):
        self.assertEqual(self.client().get("/auth/sesi").status_code, 401)
        a, _ = self.register()
        before = a.get("/auth/sesi").json()
        self.assertEqual((before["persistent"], before["quota"]), (False, dict(left=2, limit=2)))
        self.assertEqual(before["joined_at"], self.store.user("ama.uji")["created_at"].isoformat())
        self.visitors.budget.take(next(iter(self.visitors.seats.values())).lab)
        self.assertEqual(a.get("/auth/sesi").json()["quota"]["left"], 1)
        self.visitors.budget.used = self.visitors.budget.per_day  # batas harian ikut dihitung
        self.assertEqual(a.get("/auth/sesi").json()["quota"]["left"], 0)
        demo = self.client()
        demo.post("/auth/demo")
        self.assertIsNone(demo.get("/auth/sesi").json()["joined_at"])

    def test_logout_expiry_and_reset(self):
        a, _ = self.register()
        token = a.cookies[COOKIE]
        first = a.get("/lab/state").json()["token"]
        self.assertEqual(a.post("/auth/ulang").status_code, 204)
        self.assertNotEqual(a.get("/lab/state").json()["token"], first)
        self.assertEqual(a.post("/auth/keluar").status_code, 204)
        self.assertEqual(a.get("/v1/me").status_code, 401)
        # Cookie lama tidak berlaku lagi dan tidak berubah menjadi sesi demo.
        old = self.enterContext(httpx.Client(base_url=self.url, trust_env=False, cookies={COOKIE: token, "siapeudr_demo": "a" * 32}))
        self.assertEqual(old.get("/lab/state").status_code, 401)
        b, _ = self.register("kedua")
        for row in self.store.sessions.values():
            row["until"] = now() - timedelta(seconds=1)
        self.now += 61
        self.assertEqual(b.get("/v1/me").status_code, 401)

    def test_reset_keeps_gemini_budget(self):
        a, _ = self.register()
        a.get("/lab/state")
        next(iter(self.visitors.seats.values())).lab.asked = 2
        a.post("/auth/ulang")
        r = a.post("/lab/parse", json=dict(text="DE-01", engine="gemini"))
        self.assertEqual(r.status_code, 429)

    def test_profile_password_and_delete(self):
        a, _ = self.register()
        b = self.client()
        b.post("/auth/masuk", json=dict(username="ama.uji", password=SANDI))
        r = a.post("/auth/profil", json=dict(name="Ama Baru", cooperative="Koperasi Dua"))
        self.assertEqual(r.json()["name"], "Ama Baru")
        self.assertEqual(b.get("/v1/me").json()["cooperative_name"], "Koperasi Dua")
        baru = SANDI + "-baru"
        self.assertEqual(a.post("/auth/sandi", json=dict(password="salah", new_password=baru)).status_code, 401)
        self.assertEqual(a.post("/auth/sandi", json=dict(password=SANDI, new_password=baru)).status_code, 200)
        self.assertEqual(a.get("/v1/me").status_code, 200)
        self.assertEqual(b.get("/v1/me").status_code, 401)
        self.assertEqual(a.post("/auth/hapus", json=dict(password=SANDI)).status_code, 401)
        self.assertEqual(a.post("/auth/hapus", json=dict(password=baru)).status_code, 204)
        self.assertEqual(self.store.users, {})
        self.assertEqual(b.post("/auth/masuk", json=dict(username="ama.uji", password=baru)).status_code, 401)

    def test_limits_and_boundary(self):
        self.register()
        c = self.client()
        wrong = dict(username="ama.uji", password="salah-sekali")
        codes = [c.post("/auth/masuk", json=wrong).status_code for _ in range(7)]
        self.assertEqual(codes, [401] * 6 + [429])
        self.assertEqual(c.post("/auth/masuk", json=dict(username="ama.uji", password=SANDI)).status_code, 429)
        self.now += 301
        self.assertEqual(c.post("/auth/masuk", json=dict(username="ama.uji", password=SANDI)).status_code, 200)
        unknown = c.post("/auth/masuk", json=dict(username="tidak.ada", password="salah-sekali"))
        self.assertEqual((unknown.status_code, unknown.json()["detail"]), (401, "Nama pengguna atau kata sandi tidak cocok."))
        for change in (dict(password="pendek"), dict(username="a b"), dict(name="<b>"), dict(cooperative="x")):
            self.assertEqual(self.register(**({"username": "baru"} | change))[1].status_code, 422)
        outside = c.post("/auth/masuk", json=wrong, headers={"Origin": "https://outside.invalid"})
        self.assertEqual(outside.status_code, 403)
        for path in ("profil", "sandi", "hapus"):
            self.assertIn(self.client().post("/auth/" + path, json={}).status_code, (401, 422))

    def test_demo_works_when_account_storage_is_down(self):
        def down(*_):
            raise StoreOffline("rahasia-alamat")
        self.store.user = self.store.owner = self.store.add_user = self.store.end = down
        _, r = self.register()
        self.assertEqual(r.status_code, 503)
        self.assertNotIn("rahasia", r.text)
        c = self.client()
        self.assertEqual(c.post("/auth/demo").status_code, 200)
        self.assertEqual(c.get("/lab/state").status_code, 200)
        self.assertFalse(c.get("/v1/me").json()["account"])

    def test_progress_survives_restart_and_reset_clears_it(self):
        self.progress(self.store)

    def progress(self, store):
        """Keputusan G1 tetap ada di proses server baru, termasuk kelanjutannya."""
        def server():
            visitors = Visitors(Budget(2, 9), 9, 600)
            self.addCleanup(visitors.close)
            app = create_online(self.web, visitors, Accounts(store))
            return httpx.Client(base_url=f"http://127.0.0.1:{self.enterContext(temporary_api(app))}", trust_env=False, timeout=30)

        def act(client, action, **more):
            token = client.get("/lab/state").json()["token"]
            return client.post("/lab/act", json=dict(action=action, token=token, **more), headers={"Origin": str(client.base_url).rstrip("/")})

        first = server()
        origin = {"Origin": str(first.base_url).rstrip("/")}
        body = dict(username="progres", password=SANDI, name="Ama", cooperative="Koperasi")
        self.assertEqual(first.post("/auth/daftar", json=body, headers=origin).status_code, 200)
        self.assertEqual(act(first, "APPROVE").status_code, 200)
        before = first.get("/lab/state").json()
        second = server()
        second.cookies.set(COOKIE, first.cookies[COOKIE])
        after = second.get("/lab/state").json()
        self.assertEqual(after["stage"], before["stage"])
        self.assertEqual(after["order"], before["order"])
        self.assertEqual(after["events"], before["events"])
        self.assertEqual(act(second, "SUBMIT", lots=["L085"]).status_code, 200)
        third = server()
        third.cookies.set(COOKIE, first.cookies[COOKIE])
        self.assertEqual(third.get("/lab/state").json()["proofs"], {"L085": "PENDING_REVIEW"})
        self.assertEqual(third.post("/auth/ulang", headers={"Origin": str(third.base_url).rstrip("/")}).status_code, 204)
        self.assertEqual(third.get("/lab/state").json()["gate"]["gate"], "G1")
        # Simpanan rusak tidak mengunci akun.
        account = store.user("progres")["id"]
        store.save_work(account, "x", b"bukan simpanan")
        fourth = server()
        fourth.cookies.set(COOKIE, first.cookies[COOKIE])
        self.assertEqual(fourth.get("/lab/state").json()["gate"]["gate"], "G1")

    def test_supabase_store(self):
        """Jalankan pada PostgreSQL kosong: SIAPEUDR_TEST_DB_URL=postgresql://..."""
        url = os.getenv("SIAPEUDR_TEST_DB_URL")
        if not url:
            self.skipTest("SIAPEUDR_TEST_DB_URL belum diisi")
        store = SupabaseStore(url)
        self.addCleanup(store.close)
        for name in ("ama", "progres"):
            store.remove(name)
        accounts = Accounts(store)
        data = SimpleNamespace(username="ama", password=SANDI, name="Ama", cooperative="Koperasi")
        user = accounts.register(data)
        self.assertFalse(store.add_user(user))
        token = accounts.open("ama")
        again = SupabaseStore(url)  # proses server baru, migrasi dijalankan ulang
        self.addCleanup(again.close)
        self.assertEqual(Accounts(again).who(token)["name"], "Ama")
        store.profile("ama", "Ama Baru", "Koperasi Dua")
        self.assertEqual(store.owner(Accounts.digest(token))["cooperative"], "Koperasi Dua")
        store.password("ama", "x")
        self.assertIsNone(Accounts(again).who(token))
        store.add_session("lama", "ama", now() - timedelta(seconds=1))
        self.assertIsNone(store.owner("lama"))
        store.save_work("tidak-ada", "x", b"x")
        self.assertIsNone(store.work("tidak-ada"))
        store.remove("ama")
        self.assertIsNone(store.user("ama"))
        self.progress(store)
        with store.connection() as db:
            rows = db.execute("""select relname, relrowsecurity from pg_class
                where relnamespace = 'siapeudr'::regnamespace and relkind = 'r'""").fetchall()
            self.assertEqual({r["relname"]: r["relrowsecurity"] for r in rows}, dict(accounts=True, sessions=True, work=True))
            for role in ("anon", "authenticated", "service_role"):
                if db.execute("select 1 from pg_roles where rolname = %s", (role,)).fetchone():
                    allowed = db.execute("select has_schema_privilege(%s, 'siapeudr', 'usage') as ok", (role,)).fetchone()
                    self.assertFalse(allowed["ok"], role)
        store.remove("progres")

    def test_unreachable_database_is_reported_without_address(self):
        for url in ("postgresql://u:rahasia@127.0.0.1:9/x", "bukan alamat rahasia"):
            with self.assertLogs("uvicorn.error", "ERROR") as logs:
                store = SupabaseStore(url, timeout=1)
                with self.assertRaises(StoreOffline):
                    store.user("ama")
            store.close()
            self.assertNotIn("rahasia", str(logs.output))


if __name__ == "__main__":
    unittest.main()

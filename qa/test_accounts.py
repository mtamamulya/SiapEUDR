"""Uji akun demo daring: daftar, masuk, pemisahan data, batas percobaan, dan penyimpanan."""
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import httpx
from pymongo.errors import ServerSelectionTimeoutError

from api.accounts import COOKIE, Accounts, MemoryStore, MongoStore, now
from api.online import Budget, Visitors, create_online
from qa.lab_walkthrough import temporary_api

SANDI = "kopi-gayo-uji-01"


class AccountsTest(unittest.TestCase):
    def setUp(self):
        web = Path(self.enterContext(TemporaryDirectory()))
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
            raise ServerSelectionTimeoutError("rahasia-alamat")
        self.store.user = self.store.session = self.store.add_user = self.store.end = down
        _, r = self.register()
        self.assertEqual(r.status_code, 503)
        self.assertNotIn("rahasia", r.text)
        c = self.client()
        self.assertEqual(c.post("/auth/demo").status_code, 200)
        self.assertEqual(c.get("/lab/state").status_code, 200)
        self.assertFalse(c.get("/v1/me").json()["account"])

    def test_mongo_store_contract(self):
        try:
            import mongomock
        except ImportError:
            self.skipTest("mongomock tidak terpasang")
        store = MongoStore(mongomock.MongoClient(tz_aware=True).db)
        accounts = Accounts(store)
        from types import SimpleNamespace as Data
        data = Data(username="ama", password=SANDI, name="Ama", cooperative="Koperasi")
        accounts.register(data)
        self.assertFalse(store.add_user({"_id": "ama"}))
        token = accounts.open("ama")
        self.assertEqual(Accounts(store).who(token)["name"], "Ama")  # proses server baru
        store.end_all("ama")
        self.assertIsNone(Accounts(store).who(token))
        store.add_session("lama", "ama", now() - timedelta(seconds=1))
        self.assertIsNone(store.session("lama"))
        store.remove("ama")
        self.assertIsNone(store.user("ama"))


if __name__ == "__main__":
    unittest.main()

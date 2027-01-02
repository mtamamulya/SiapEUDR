"""Uji demo daring. Sesi antar pengunjung terpisah, kuota Gemini, dan batas HTTP."""
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import httpx

from api.online import COOKIE, Budget, Visitors, create_online
from qa.lab_walkthrough import temporary_api

LOTS = ["L0" + str(i) for i in range(85, 91)]


class OnlineTest(unittest.TestCase):
    def setUp(self):
        web = Path(self.enterContext(TemporaryDirectory()))
        for name in ("index", "agen", "404"):
            (web / (name + ".html")).write_text(name, encoding="utf-8")
        (web / "agen" / "__next.agen").mkdir(parents=True)
        (web / "agen" / "__next.agen" / "__PAGE__.txt").write_text("segmen", encoding="utf-8")
        self.now = 0
        self.day = date(2027, 1, 10)
        self.visitors = Visitors(Budget(2, 3, lambda: self.day), 3, 60, lambda: self.now)
        self.url = f"http://127.0.0.1:{self.enterContext(temporary_api(create_online(web, self.visitors)))}"

    def visitor(self):
        c = self.enterContext(httpx.Client(base_url=self.url, trust_env=False, timeout=30,
                                           headers={"Origin": self.url}))
        self.assertEqual(c.get("/agen").text, "agen")
        self.assertEqual(c.get("/lab/state").status_code, 401)
        self.assertEqual(c.post("/auth/demo").status_code, 200)
        return c

    def act(self, c, action, **kwargs):
        token = c.get("/lab/state").json()["token"]
        r = c.post("/lab/act", json=dict(action=action, token=token, **kwargs))
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_visitors_are_separate(self):
        a, b = self.visitor(), self.visitor()
        before = b.get("/lab/state").json()
        self.act(a, "APPROVE")
        self.act(a, "SUBMIT", lots=LOTS)
        self.assertEqual(self.act(a, "ACCEPT", lots=LOTS, reason="Cocok")["inventory"]["ready"], 10300)
        self.assertEqual(b.get("/lab/state").json(), before)
        self.assertEqual(b.get("/v1/lots").json()["summary"]["ready"], 8500)
        self.act(a, "APPROVE")
        self.act(a, "PREVIEW")
        done = self.act(a, "APPROVE")
        self.assertEqual(done["stage"], "PUBLISHED")
        uri = "/lab/files/" + done["order"]["id"] + "/ringkasan.pdf"
        self.assertTrue(a.get(uri).content.startswith(b"%PDF"))
        self.assertEqual(b.get(uri).status_code, 403)

    def test_expiry_and_capacity(self):
        a = self.visitor()
        first = a.get("/lab/state").json()["token"]
        folder = Path(next(iter(self.visitors.seats.values())).lab.folder.name)
        self.now = 61
        self.assertNotEqual(a.get("/lab/state").json()["token"], first)
        self.assertFalse(folder.exists())
        for _ in range(4):
            self.now += 1
            self.visitor().get("/lab/state")
        self.assertEqual(len(self.visitors.seats), 3)
        self.assertNotIn(a.cookies[COOKIE], self.visitors.seats)

    def test_gemini_budget(self):
        a, b = self.visitor(), self.visitor()
        body = dict(text="DE-01", engine="gemini")
        with patch("api.agent_language.parse_instruction", return_value={}) as call:
            codes = [c.post("/lab/parse", json=body).status_code for c in (a, a, a, b, b)]
            self.assertEqual(codes, [200, 200, 429, 200, 429])
            self.assertEqual(call.call_count, 3)
            self.assertEqual(b.post("/lab/parse", json=dict(text="DE-01")).status_code, 200)
            self.day = date(2027, 1, 11)
            self.assertEqual(b.post("/lab/parse", json=body).status_code, 200)

    def test_boundary(self):
        bare = self.enterContext(httpx.Client(base_url=self.url, trust_env=False))
        self.assertEqual(bare.get("/lab/state").status_code, 401)
        self.assertEqual(bare.get("/healthz").json(), {"status": "ok"})
        self.assertEqual(self.visitors.seats, {})
        self.assertNotIn("set-cookie", bare.get("/").headers)
        demo = bare.post("/auth/demo", headers={"X-Forwarded-Proto": "https", "Origin": self.url})
        for flag in ("HttpOnly", "Secure", "SameSite=lax"):
            self.assertIn(flag, demo.headers["set-cookie"])
        self.assertEqual(bare.get("/tidak-ada").status_code, 404)
        self.assertEqual(bare.get("/agen/__next.agen.__PAGE__.txt").text, "segmen")
        self.assertEqual(bare.get("/..%2f..%2fagent%2f.env").status_code, 404)
        c = self.visitor()
        body = dict(text="DE-01")
        for origin in ("https://outside.invalid", ""):
            self.assertEqual(c.post("/lab/parse", json=body, headers={"Origin": origin}).status_code, 403)
        self.assertEqual(c.post("/lab/parse", json=dict(text="x" * 20000)).status_code, 413)
        self.assertEqual(c.get("/lab/state").headers["X-SiapEUDR-Data"], "synthetic")


if __name__ == "__main__":
    unittest.main()

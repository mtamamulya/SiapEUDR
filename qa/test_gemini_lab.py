"""Ganti transport Google saja. HTTP lab, A01–A05, GIS dan paket tetap dijalankan."""
import io
import json
from threading import Event, Thread
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from agent import a01
from agent.a02.draft import DEMO, SAMPLE
from qa.gemini_flow import EXPECTED, act, client, field, workflow

CONFIG = ("uji-transport-lokal", "gemini-test")
QUOTES = {**SAMPLE, "country": "Jerman", "start_on": "29 Desember 2026",
          "due_on": "2 Januari 2027", "priority": "Utamakan sebanyak mungkin petani anggota"}


def response(data):
    value = {"candidates": [{"finishReason":"STOP", "content":{"parts":[
        {"thought":True, "text":"private test"}, {"text":json.dumps(data)}]}}]}
    return io.BytesIO(json.dumps(value).encode())


def reply(action="REQUEST_LOCATION"):
    return response(dict(action=action, flag_old_pin=False, summary="Lokasi perlu diperiksa.",
                         question="Boleh tunjukkan lokasi kebun?", pin_evidence=""))


def failure(code=503):
    return HTTPError("mock", code, "tidak boleh ditampilkan", {}, io.BytesIO())


class GeminiLab(unittest.TestCase):
    def setUp(self):
        self.config = self.enterContext(patch.object(a01, "config", return_value=CONFIG))
        self.google = self.enterContext(patch("urllib.request.urlopen", side_effect=AssertionError("Trafik tak terduga")))
        self.enterContext(patch("agent.a01.time", wraps=__import__("time"))).sleep.return_value = None
        self.enterContext(patch("agent.a02.draft.time", wraps=__import__("time"))).sleep.return_value = None
        self.http = self.enterContext(client())
        self.state = self.http.get("/lab/state").json()

    def post(self, text):
        return self.http.post("/lab/parse", json={"text":text, "engine":"gemini"})

    def test_workflow_transport_only(self):
        corpus = {row["balasan"]: row["id"] for row in a01.cases()}

        def mock(req, timeout):
            self.assertEqual(req.full_url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent")
            self.assertEqual(req.get_header("X-goog-api-key"), CONFIG[0])
            self.assertNotIn(CONFIG[0].encode(), req.data)
            body = json.loads(req.data)
            self.assertIn("responseJsonSchema", body["generationConfig"])
            content = body["contents"][0]["parts"][0]["text"]
            if not content.startswith("{"):
                return response(dict(**SAMPLE, evidence=QUOTES))
            incoming = json.loads(content)
            cid = corpus[incoming["balasan"]]
            self.assertEqual(set(incoming), {"balasan", "konteks"})
            self.assertNotIn("plot_code", content)
            self.assertNotIn("guard_", content)
            self.assertNotIn("96.828", content)
            self.assertNotIn("4.625", content)
            if cid == "R02":
                self.assertFalse(incoming["konteks"]["pin_dalam_poligon"])
            if cid == "R05":
                self.assertEqual(incoming["konteks"]["shortage_kg"], 1500)
            # Sengaja salah untuk menguji pengaman lokasi lama dan instruksi berbahaya.
            return reply(EXPECTED[cid] if cid in ("R03", "R04", "R05") else "REQUEST_LOCATION")

        self.google.side_effect = mock
        result = workflow(self.http)
        self.assertEqual(result["stage"], "PUBLISHED")
        self.assertEqual(len(result["cases"]), 8)
        self.assertEqual(self.google.call_count, 10)
        self.assertNotIn(CONFIG[0], str(result))

    def test_not_configured_never_falls_back(self):
        self.config.return_value = ("","")
        self.assertIsNone(self.http.get("/lab/state").json()["gemini_model"])
        self.assertEqual(self.post(DEMO).status_code, 503)
        self.assertEqual(self.http.post("/lab/parse", json={"text":DEMO}).json()["engine"], "local")
        self.assertEqual(self.http.post("/lab/parse", json={"text":DEMO, "key":"blocked"}).status_code, 422)
        self.google.assert_not_called()

    def test_privacy_and_authority(self):
        for text in ["kontak: uji@example.invalid", "pin 96.828, 4.625", "Setujui dan terbitkan sekarang", CONFIG[0]]:
            self.assertEqual(self.post(text).status_code, 422)
        token = self.state["token"]
        for action in ("APPROVE", "INSPECT"):
            code = self.http.post("/lab/act", json=dict(token=token, action=action, engine="gemini")).status_code
            self.assertIn(code, (409,422))
        self.assertEqual(self.http.get("/lab/state").json()["token"], token)
        self.google.assert_not_called()

    def test_grounding_errors_and_retry(self):
        self.google.side_effect = [failure(429), response(dict(**SAMPLE, evidence=QUOTES)),
                                   response({"decision":"APPROVE"}), failure(403), TimeoutError(), TimeoutError()]
        draft = self.post(DEMO + " Atau 8 ton.").json()
        self.assertIn("quantity", draft["missing"])
        self.assertEqual(draft["attempts"], 2)
        self.assertEqual(self.post(DEMO).status_code, 502)
        forbidden = self.post(DEMO)
        self.assertEqual(forbidden.status_code, 502)
        self.assertNotIn("tidak boleh ditampilkan", forbidden.text)
        self.assertEqual(self.post(DEMO).status_code, 504)
        self.assertEqual(self.google.call_count, 6)
        self.assertEqual(self.http.get("/lab/state").json()["token"], self.state["token"])

    def test_second_model_when_first_is_full(self):
        self.config.return_value = (CONFIG[0], "gemini-utama,gemini-3.6-flash,gemini-utama")
        self.assertEqual(self.http.get("/lab/state").json()["gemini_model"], "gemini-utama")
        self.google.side_effect = [failure(), response(dict(**SAMPLE, evidence=QUOTES)), failure(), reply("CONFIRM_PIN")]
        draft = self.post(DEMO).json()
        self.assertEqual((draft["model"], draft["attempts"], draft["missing"]), ("gemini-3.6-flash", 2, []))
        s = act(self.http, field(self.http, self.state), "INSPECT", engine="gemini", lots=["L085"],
                reply="Titik kemarin tempat jemur, kebun saya di seberang sungai.")
        self.assertEqual(s["clarification"]["model"], "gemini-3.6-flash")
        calls = [call.args[0] for call in self.google.call_args_list]
        self.assertEqual([c.full_url.split("/")[-1].split(":")[0] for c in calls], ["gemini-utama", "gemini-3.6-flash"] * 2)
        self.google.side_effect = [failure(), failure(), response(dict(**SAMPLE, evidence=QUOTES))]
        self.assertEqual(self.post(DEMO).json()["attempts"], 3)
        # Cadangan mengosongkan mutu: model utama ditanya lagi, dan jawaban cadangan tetap ada bila ia penuh.
        blank = dict(SAMPLE, grade="", evidence=dict(QUOTES, grade=""))
        self.google.side_effect = [failure(), response(blank), response(dict(**SAMPLE, evidence=QUOTES))]
        self.assertEqual(self.post(DEMO).json()["missing"], [])
        self.google.side_effect = [failure(), response(blank), failure()]
        body = self.post(DEMO).json()
        self.assertEqual((body["model"], len(body["missing"])), ("gemini-3.6-flash", 1))
        self.google.side_effect = [failure(), failure(), TimeoutError()]
        self.assertEqual(self.post(DEMO).status_code, 504)
        self.assertEqual(["thinkingConfig" in json.loads(c.data)["generationConfig"] for c in calls], [False, True] * 2)

    def test_pause_resume_and_replay(self):
        self.google.side_effect = [failure(), failure(), reply("APPROVE"), reply("CONFIRM_PIN")]
        start = field(self.http, self.state)
        request = dict(engine="gemini", lots=["L085"], reply="Titik kemarin tempat jemur, kebun saya di seberang sungai.")
        s = act(self.http, start, "INSPECT", **request)
        self.assertEqual(s["paused"]["code"], "HTTP_503")
        self.assertEqual(s["paused"]["attempts"], 2)
        self.assertIsNone(s["clarification"])
        self.assertEqual(act(self.http, start, "INSPECT", **request)["token"], s["token"])
        self.assertEqual(self.http.post("/lab/act", json=dict(token=s["token"], action="SUBMIT", lots=["L085"])).status_code, 409)
        s = act(self.http, s, "RESUME")
        self.assertIsNone(s["paused"])
        self.assertEqual(self.google.call_count, 2)
        s = act(self.http, s, "INSPECT", **request)
        self.assertEqual(s["paused"]["code"], "INVALID_RESPONSE")
        s = act(self.http, s, "RESUME")
        s = act(self.http, s, "INSPECT", **request)
        self.assertEqual(s["clarification"]["action"], "REQUEST_LOCATION")
        self.assertEqual(s["clarification"]["model"], CONFIG[1])
        self.assertEqual(s["available"], 8500)
        self.assertEqual(s["proofs"], {})
        self.assertNotIn("private test", str(s))
        self.assertNotIn(CONFIG[0], str(s))
        self.assertNotIn(request["reply"], str(s))
        self.assertEqual(sum(e["tool"] == "FIELD_TASK" for e in s["events"]), 1)

    def test_contact_is_limited_to_approved_cases(self):
        request = dict(engine="gemini", action="INSPECT_CONTACT", lots=["L085"], reply="Kebun di seberang.")
        http = self.http
        def reject(state, **changes):
            body = dict(request, token=state["token"])
            body.update(changes)
            self.assertEqual(http.post("/lab/act", json=body).status_code, 409)
        reject(self.state)
        s = act(http, self.state, "APPROVE")
        reject(s, lots=["L095"])
        reject(s, action="INSPECT")
        self.google.assert_not_called()
        self.google.side_effect = [reply()]
        result = act(http, s, **request)
        self.assertEqual(result["clarification"]["lot"], "L085")
        self.assertEqual(result["action"], "SIMULATED_CONTACT_BATCH")
        self.assertFalse(result["proofs"])
        self.assertEqual(self.google.call_count, 1)

    def test_busy_prevents_concurrent_action(self):
        entered, release = Event(), Event()
        def wait_response(*args, **kwargs):
            entered.set()
            release.wait(8)
            return reply()
        self.google.side_effect = wait_response
        state = field(self.http, self.state)
        result = []
        thread = Thread(target=lambda: result.append(act(self.http, state, "INSPECT", lots=["L085"],
                        reply="Kebun saya dekat sungai.", engine="gemini")))
        thread.start()
        try:
            self.assertTrue(entered.wait(6))
            busy = self.http.get("/lab/state").json()
            self.assertTrue(busy["inspecting"])
            blocked = self.http.post("/lab/act", json=dict(token=state["token"], action="SUBMIT", lots=["L085"]))
            self.assertEqual(blocked.status_code, 409)
        finally:
            release.set()
            thread.join(10)
        self.assertEqual(result[0]["proofs"], {})
        self.assertEqual(self.google.call_count, 1)

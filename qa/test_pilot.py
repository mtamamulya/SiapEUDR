"""Gemini memilih alat. Hanya transport Google yang diganti; stok, GIS, planner dan G1 tetap asli."""
import io
import json
import unittest
from unittest.mock import patch

from agent import a01
from agent.a02.draft import SAMPLE
from qa.gemini_flow import act, client
from qa.test_gemini_lab import CONFIG, failure

ALL = [f"F0{i}" for i in range(85, 91)]
CHECKS = ("get_inventory", "check_forest_overlap", "check_documents")


def call(name, reason="Langkah ini diperlukan.", **args):
    value = {"candidates": [{"content": {"role": "model", "parts": [
        {"functionCall": {"id": "x", "name": name, "args": dict(args, reason=reason)}, "thoughtSignature": "s"}]}}]}
    return io.BytesIO(json.dumps(value).encode())


class PilotLab(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(a01, "config", return_value=CONFIG))
        self.google = self.enterContext(patch("urllib.request.urlopen", side_effect=AssertionError("Trafik tak terduga")))
        self.enterContext(patch("agent.pilot.time.sleep"))
        self.http = self.enterContext(client())
        self.state = self.http.get("/lab/state").json()

    def confirm(self, *replies):
        self.google.side_effect = list(replies)
        return act(self.http, self.state, "CONFIRM", engine="gemini", values=SAMPLE)

    def sent(self, index=-1):
        body = json.loads(self.google.call_args_list[index].args[0].data)
        return json.loads(body["contents"][0]["parts"][0]["text"]), body

    def failed(self, action, status, **kwargs):
        before = self.http.get("/lab/state").json()
        r = self.http.post("/lab/act", json=dict(token=before["token"], action=action, engine="gemini", **kwargs))
        self.assertEqual(r.status_code, status, r.text)
        self.assertEqual(self.http.get("/lab/state").json(), before)

    def test_model_chooses_order_and_replans_from_reason(self):
        s = self.confirm(*map(call, CHECKS), call("propose_contact", "Enam petani kurang surat.", farmer_ids=ALL))
        self.assertEqual([e["tool"] for e in s["events"]], [*CHECKS, "propose_contact"])
        self.assertEqual([e["seq"] for e in s["events"]], [1, 2, 3, 4])
        self.assertEqual(s["events"][-1]["reason"], "Enam petani kurang surat.")
        self.assertEqual((s["gate"]["gate"], s["gate"]["mode"], s["gate"]["revision"]), ("G1", "CONTACT", 1))
        self.assertIsNone(s["action"])
        context, body = self.sent()
        self.assertEqual(context["langkah_sebelumnya"][-1]["hasil"]["jumlah_kg"]["ready_kg"], 8500)
        names = body["toolConfig"]["functionCallingConfig"]["allowedFunctionNames"]
        self.assertFalse([n for n in names if "approve" in n or "publish" in n])

        # Rencana yang sama dan yang kurang kg ditolak kode, lalu Gemini memperbaikinya.
        rest = [f for f in ALL if f != "F085"]
        self.google.side_effect = [call("propose_contact", farmer_ids=ALL), call("propose_field_visit", farmer_ids=ALL[:2]),
                                   call("propose_contact", "F085 berhalangan, lima petani lain cukup.", farmer_ids=rest)]
        s = act(self.http, s, "REJECT", engine="gemini", reason="F085 sedang di luar kota")
        context, _ = self.sent()
        self.assertEqual(context["rencana_ditolak"][0]["alasan_pengurus"], "F085 sedang di luar kota")
        errors = [step["hasil"]["galat"] for step in context["langkah_sebelumnya"]]
        self.assertIn("sudah ditolak", errors[0])
        self.assertIn("Masih kurang", errors[1])
        self.assertEqual([c["farmer_id"] for c in s["cases"]], sorted(rest, key=[c["farmer_id"] for c in s["cases"]].index))
        self.assertEqual((s["gate"]["revision"], s["gate"]["mode"]), (2, "CONTACT"))

        # Alur tetap sampai terbit dengan lima petani. Izin hanya dari pengurus.
        s = act(self.http, s, "APPROVE")
        lots = [lot for c in s["cases"] for lot in c["lot_ids"]]
        self.assertNotIn("L085", lots)
        s = act(self.http, s, "SUBMIT", lots=lots)
        s = act(self.http, s, "ACCEPT", lots=lots, reason="Cocok")
        self.assertEqual((s["stage"], s["available"]), ("WAIT_G2", 10200))
        for action in ("APPROVE", "PREVIEW", "APPROVE"):
            s = act(self.http, s, action)
        self.assertEqual((s["stage"], s["selected"]["kg"]), ("PUBLISHED", 10000))
        self.assertNotIn(CONFIG[0], str(s))

    def test_order_of_checks_is_enforced(self):
        s = self.confirm(call("propose_contact", farmer_ids=ALL), call("check_documents"), *map(call, CHECKS),
                         call("get_inventory"), call("propose_field_visit", farmer_ids=ALL))
        errors = [step["hasil"].get("galat") for step in self.sent()[0]["langkah_sebelumnya"]]
        self.assertEqual([bool(e) for e in errors], [True, True, False, False, False, True])
        self.assertEqual(s["gate"]["mode"], "FIELD")
        self.assertEqual(len(s["events"]), 4)
        self.assertEqual(act(self.http, s, "APPROVE")["action"], "FIELD_TASK")

    def test_bad_model_output_changes_nothing(self):
        for replies, status in (([call("approve_g1")], 502), ([call("get_inventory", "")], 502),
                                ([failure(), failure()], 502), ([TimeoutError(), TimeoutError()], 504),
                                ([call("get_inventory", "Hubungi uji@example.invalid")], 502),
                                ([call("get_inventory") for _ in range(8)], 502)):
            self.google.side_effect = replies
            self.failed("CONFIRM", status, values=SAMPLE)
        self.google.side_effect = [call("propose_contact", farmer_ids=["F999"]) for _ in range(8)]
        self.failed("REJECT", 502, reason="Tidak setuju")

    def test_privacy_and_scope(self):
        self.failed("REJECT", 422, reason="Hubungi 081234567890")
        self.failed("REJECT", 422, reason="")
        self.failed("APPROVE", 422)
        self.google.assert_not_called()

    def test_stop_limit_and_local_fallback(self):
        self.google.side_effect = [call("ask_manager", "Petani mana yang boleh dihubungi?")]
        s = act(self.http, self.state, "REJECT", engine="gemini", reason="Jangan hubungi siapa pun")
        self.assertEqual((s["stage"], s["gate"], s["events"][-1]["result_code"]), ("BLOCKED", None, "STOP"))
        s = act(self.http, s, "CONFIRM", values=SAMPLE)
        self.assertEqual([e["tool"] for e in s["events"]][:3], ["get_inventory", "check_documents", "check_forest_overlap"])
        self.assertNotIn("reason", s["events"][0])
        self.google.side_effect = [call("propose_field_visit", farmer_ids=ALL), call("propose_contact", farmer_ids=ALL[1:])]
        for _ in range(3):
            s = act(self.http, s, "REJECT", engine="gemini", reason="Cari cara lain")
        self.assertEqual(self.google.call_count, 3)
        self.assertIn(s["stage"], ("WAIT_G1", "BLOCKED"))


if __name__ == "__main__":
    unittest.main()

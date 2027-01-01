"""Batas G1–G3 dengan sesi lokal, tanpa jaringan, Gemini atau LangGraph."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from agent.a01 import cases
from agent.a03.service import decision, read_demo
from agent.a04.service import answer
from agent.a05.__main__ import checked_order, simulate
from agent.a05.recovery import Recovery

OID = "pesanan-sintetis"
FOUR = ["L085", "L086", "L087", "L088"]
TWO = ["L089", "L090"]


class Gates(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "gate.sqlite"
        self.r = Recovery(self.path)
        self.checked = checked_order(OID, direct=True)
        self.first = self.r.db.begin(self.checked)["pending"]

    def reject_contact(self):
        body = decision(self.first, "REJECT", "Tinjau di lapangan")
        return self.r.db.decide(OID, body, "MANAGER")["pending"]

    def approve_field(self):
        return self.r.db.decide(OID, decision(self.reject_contact(), "APPROVE"), "MANAGER")

    def apply(self, op, data):
        return self.r.apply(OID, op, data, "MANAGER")

    def test_reject_then_fresh_g1(self):
        first = self.first
        self.assertEqual(self.checked["totals"]["shortage_kg"], 1500)
        self.assertEqual(len(first["cases"]), 6)
        self.assertEqual(first["potential_kg"], 1800)
        self.assertEqual(first["mode"], "CONTACT")
        self.assertRaises(PermissionError, self.r.db.decide, OID, decision(first,"APPROVE"), "FIELD")
        for key in ("revision", "order_version"):
            for bad in (True, 1.0, "1"):
                altered = {**decision(first, "APPROVE"), key: bad}
                self.assertRaises(ValueError, self.r.db.decide, OID, altered, "MANAGER")
        field = self.reject_contact()
        self.assertEqual(field, self.reject_contact())
        self.assertNotEqual(field["subject_id"], first["subject_id"])
        self.assertEqual(field["mode"], "FIELD")
        self.assertIsNone(self.r.db.get(OID)["action"])
        self.assertRaises(ValueError, self.r.attach, OID)
        self.assertRaises(ValueError, self.r.db.decide, OID, decision(first,"APPROVE"), "MANAGER")
        for _ in range(2):
            current = self.r.db.decide(OID, decision(field,"APPROVE"), "MANAGER")
            self.assertEqual(current["action"]["type"], "FIELD_TASK")
            self.assertTrue(current["action"]["simulated"])
            self.r.attach(OID)
        with self.r.db.tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM actions").fetchone()[0], 1)

    def test_changed_lot_same_snapshot_id_before_attach(self):
        self.approve_field()
        def changed(source):
            sid, lots = read_demo(source)
            lots[0]["lot_version"] += 1
            return sid, lots
        with self.assertRaisesRegex(ValueError, "Snapshot G1"):
            Recovery(self.path, changed).attach(OID)

    def test_task_checkpoint_mismatch(self):
        self.approve_field()
        self.r.attach(OID)
        state = self.r.status(OID)
        state["task_id"] = "bukan-tugas-ini"
        with self.r.db.tx() as db:
            db.execute("UPDATE checkpoints SET state=? WHERE id=?", (json.dumps(state),OID))
        self.assertRaisesRegex(ValueError, "STALE_STATE", self.r.resume, OID, state["run_id"])

    def test_read_only_trace(self):
        self.approve_field()
        self.r.attach(OID)
        with patch("agent.a05.recovery.encode", side_effect=AssertionError("menulis ulang")):
            self.assertTrue(self.r.trace(OID))

    def test_resume_while_inflight_ignores_late_result(self):
        self.approve_field()
        self.r.attach(OID)
        def restart(*args):
            state = self.r.status(OID)
            self.assertIsNotNone(state["inflight"])
            self.r.resume(OID, state["run_id"])
            raise TimeoutError
        with patch("agent.a01.inspect_reply", side_effect=restart):
            self.assertRaisesRegex(ValueError, "terlambat", simulate, self.r, OID, "OK")
        self.assertEqual(self.r.status(OID)["completed"], {})
        self.assertEqual(simulate(self.r, OID, "OK"), ("REQUEST_LOCATION", 1))

    def test_wrong_case_and_swapped_reply_blocked_before_transport(self):
        self.approve_field()
        self.r.attach(OID)
        self.assertEqual(simulate(self.r, OID, "TIMEOUT"), (None, 2))
        self.r.resume(OID, self.r.status(OID)["run_id"])
        with patch("agent.a01.inspect_reply") as transport:
            for row in (cases()[2], cases()[1], {}, {**cases()[0], "balasan":" "}):
                self.assertRaises(ValueError, self.r.inspect, OID, "demo-R01", row, "dummy", "gemini-test")
            transport.assert_not_called()
        self.assertEqual(simulate(self.r, OID, "OK"), ("REQUEST_LOCATION", 1))
        self.apply("evidence", FOUR)
        with patch("agent.a01.inspect_reply") as transport:
            self.assertRaises(ValueError, self.r.inspect, OID, "late", cases()[0], "dummy", "gemini-test")
            transport.assert_not_called()

    def test_layer_change_after_g2_blocks_g3(self):
        self.approve_field()
        self.r.attach(OID)
        gate = self.apply("evidence", FOUR + TWO)["pending"]
        alloc = self.apply("decision", answer(gate, "APPROVE"))["allocation_id"]
        pending = self.apply("preview", alloc)["pending"]
        def changed(source):
            sid, lots = read_demo(source)
            lots[0]["geo_status"] = "REVIEW"
            return sid, lots
        other = Recovery(self.path, changed)
        self.assertRaisesRegex(ValueError, "STALE_STATE", other.apply, OID,
                               "decision", answer(pending, "APPROVE"), "MANAGER")
        self.assertEqual(self.r.status(OID)["stage"], "WAIT_G3")
        self.assertRaises(PermissionError, self.r.read(OID)[1].download, "MANAGER")

    def test_real_planner_private_preview_and_reject_g3(self):
        self.approve_field()
        self.r.attach(OID)
        def available():
            return self.r.read(OID)[1].result["available_kg"]
        self.assertEqual(available(), 8500)
        self.assertRaises(PermissionError, self.r.apply, OID, "evidence", FOUR, "FIELD")
        self.assertEqual(self.apply("evidence", FOUR)["stage"], "WAITING_DATA")
        self.assertEqual(available(), 9500)
        self.assertRaises(PermissionError, self.apply, "preview", "invalid")
        original = self.apply("evidence", TWO)["pending"]
        self.assertEqual(available(), 10300)
        self.assertEqual(original["gate"], "G2")
        date = self.apply("decision", answer(original, "REQUEST_RESERVE"))["pending"]
        self.assertEqual(date["gate"], "CONFIRM_DATE")
        revised = self.apply("decision", answer(date, "APPROVE"))["pending"]
        self.assertRaises(ValueError, self.apply, "decision", answer(original, "APPROVE"))
        state, order = self.r.read(OID)
        self.assertIsNone(state["allocation_id"])
        self.assertEqual(available(), 10150)
        self.assertEqual(order.order["due_on"], "2027-01-01")
        self.assertEqual([order.selected[k] for k in ("kg","cost_idr","farmer_count")],
                         [10000, 847000000, 88])
        self.assertEqual(order.delta["lot_masuk"], ["L087"])
        self.assertEqual(order.delta["lot_keluar"], ["L079", "L081"])
        alloc = self.apply("decision", answer(revised, "APPROVE"))["allocation_id"]
        preview = self.apply("preview", alloc)["pending"]
        self.assertEqual(preview["gate"], "G3")
        self.assertRaises(PermissionError, self.r.read(OID)[1].download, "MANAGER")
        self.assertRaises(PermissionError, self.r.apply, OID, "decision", answer(preview,"APPROVE"), "FIELD")
        end = self.apply("decision", answer(preview, "REJECT", "Cek ulang"))
        self.assertEqual(end["stage"], "PRIVATE")
        self.assertEqual(end["allocation_id"], alloc)
        self.assertEqual(end["calls"], 8)
        self.r.resume(OID, end["run_id"])
        self.assertRaises(ValueError, self.apply, "decision", answer(preview, "APPROVE"))
        self.assertRaises(PermissionError, self.r.read(OID)[1].download, "MANAGER")

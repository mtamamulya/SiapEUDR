"""Test pembacaan HTTP oleh kode TS PR #4. Tidak memerlukan server tim."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import shutil
import unittest

from agent.a03.service import decision
from agent.a04.service import answer
from agent.a05.__main__ import checked_order, simulate
from agent.a05.recovery import Recovery
from qa.fixture_http import fixture, loopback


@unittest.skipUnless(shutil.which("node") and
    (Path(__file__).resolve().parents[1]/"web/src/lib/api/index.ts").is_file(),
    "Memerlukan sumber web C02 dan Node 24")
class Contract(unittest.TestCase):
    def test_agent_to_c02(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        oid = "sim-de-01"
        path = Path(tmp.name) / "sim.sqlite"
        store = Recovery(path)

        def probe(gate, ready, status="WAITING_DATA"):
            view = fixture(store, oid)
            with loopback(view) as port:
                p = subprocess.run(["node", "--experimental-strip-types",
                                    str(Path(__file__).with_name("probe_c02.mjs")),
                                    port, gate, str(ready), status],
                                   capture_output=True, text=True, timeout=20)
            self.assertEqual(p.returncode, 0, p.stderr)
            result = json.loads(p.stdout)
            self.assertEqual(result["source"], "SYNTHETIC_LOOPBACK")
            print(p.stdout.strip())
            return result

        checked = checked_order(oid, direct=True)
        example = Path(__file__).resolve().parents[1] / "contoh-integrasi.json"
        self.assertEqual(checked["draft"], json.loads(example.read_text(encoding="utf-8-sig"))["create_order"])
        s = store.db.begin(checked)
        self.assertEqual(probe("G1", 8500)["revision"], 1)
        s = store.db.decide(oid, decision(s["pending"], "REJECT"), "MANAGER")
        self.assertIsNone(s["action"])
        self.assertEqual(probe("G1", 8500)["revision"], 2)
        store.db.decide(oid, decision(s["pending"], "APPROVE"), "MANAGER")
        store.attach(oid)
        self.assertEqual(simulate(store, oid, "503"), (None, 2))
        probe("-", 8500)
        store = Recovery(path)
        store.resume(oid, store.status(oid)["run_id"])
        self.assertEqual(simulate(store, oid, "OK"), ("REQUEST_LOCATION", 1))
        store.apply(oid, "evidence", ["L085","L086","L087","L088"], "MANAGER")
        probe("-", 9500)
        s = store.apply(oid, "evidence", ["L089","L090"], "MANAGER")
        probe("G2", 10300, "READY")
        s = store.apply(oid, "decision", answer(s["pending"],"APPROVE"), "MANAGER")
        store.apply(oid, "preview", s["allocation_id"], "MANAGER")
        probe("G3", 300, "ALLOCATED")

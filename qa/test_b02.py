"""B02 tests through FastAPI and a disposable, loopback-only MongoDB replica set."""

from contextlib import contextmanager, suppress
import csv
from io import StringIO
import json
import os
from pathlib import Path
from secrets import token_urlsafe
from shutil import which
import socket
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure

from api.database import Settings
from api.main import create_app
from api.sessions import SessionInput, create_user


ROOT = Path(__file__).resolve().parents[1]
MONGOD = os.environ.get("SIAPEUDR_TEST_MONGOD") or which("mongod")


def _wait_for_mongo(process, log, ready):
    deadline = monotonic() + 30
    while process.poll() is None and monotonic() < deadline:
        try:
            if ready():
                return
        except ConnectionFailure:
            pass
        sleep(0.2)
    tail = "\n".join(log.read_text(encoding="utf-8", errors="replace").splitlines()[-4:]) if log.exists() else ""
    raise RuntimeError(f"Instans MongoDB uji tidak siap. {tail}")


@contextmanager
def isolated_mongo(executable):
    with TemporaryDirectory(prefix="siapeudr-b02-") as folder:
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            host = f"127.0.0.1:{listener.getsockname()[1]}"
        log = Path(folder) / "mongod.log"
        port = host.split(":")[1]
        process = subprocess.Popen(
            [executable, "--dbpath", folder, "--bind_ip", "127.0.0.1", "--port", port,
             "--replSet", "siapeudr_b02", "--logpath", str(log)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        uri = f"mongodb://{host}/?directConnection=true"
        with MongoClient(uri, serverSelectionTimeoutMS=500) as control:
            owns_endpoint = False
            try:
                _wait_for_mongo(process, log, lambda: control.admin.command("ping")["ok"])
                if control.admin.command("serverStatus")["pid"] != process.pid:
                    raise RuntimeError("Port uji sudah dipakai proses MongoDB lain.")
                owns_endpoint = True
                control.admin.command("replSetInitiate", {"_id": "siapeudr_b02", "members": [{"_id": 0, "host": host}]})
                _wait_for_mongo(process, log, lambda: control.admin.command("hello")["isWritablePrimary"])
                yield uri
            finally:
                if owns_endpoint and process.poll() is None:
                    with suppress(ConnectionFailure):
                        control.admin.command("shutdown", force=True)
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.terminate()
                    process.wait(timeout=10)


class B02ContractTests(unittest.TestCase):
    def test_openapi_exposes_b02_contract(self):
        paths = create_app(Settings("mongodb://127.0.0.1:1")).openapi()["paths"]
        expected = {"/v1/session": {"post", "delete"}, "/v1/me": {"get"}, "/v1/lots": {"get"},
                    "/v1/plots/{plot_id}/checks": {"get"}, "/v1/imports": {"post"},
                    "/v1/imports/{import_id}/commit": {"post"}, "/v1/orders": {"get", "post"},
                    "/v1/orders/{order_id}": {"get", "patch"}}
        for route, methods in expected.items():
            self.assertEqual(set(paths[route]), methods)


@unittest.skipUnless(MONGOD, "Tetapkan SIAPEUDR_TEST_MONGOD untuk uji MongoDB terisolasi.")
class B02MongoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.uri = cls.enterClassContext(isolated_mongo(MONGOD))
        cls.stock_csv = (ROOT / "data/stok-demo.csv").read_bytes()
        cls.geojson = (ROOT / "data/kebun-demo.geojson").read_bytes()
        cls.harvest_csv = (ROOT / "data/riwayat-panen.csv").read_bytes()

    def setUp(self):
        app = create_app(Settings(self.uri, f"siapeudr_b02_{uuid4().hex}", demo_mode=True))
        self.api = self.enterContext(TestClient(app))
        self.db = app.state.database
        self.manager = self.login("DEMO", "manager", "MANAGER")

    def login(self, coop_code, username, role):
        user = SessionInput(coop_code=coop_code, username=username, password=token_urlsafe(20))
        create_user(self.db, user, role)
        response = self.api.post("/v1/session", json=user.model_dump())
        self.assertEqual(response.status_code, 200, response.text)
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    def stage(self, key, stock=None, plots=None, history=False, headers=None):
        files = {"stock_csv": ("stok.csv", self.stock_csv if stock is None else stock, "text/csv"),
                 "plots_geojson": ("kebun.geojson", self.geojson if plots is None else plots, "application/geo+json")}
        if history:
            files["harvest_csv"] = ("panen.csv", self.harvest_csv, "text/csv")
        return self.api.post("/v1/imports", files=files, headers={**(headers or self.manager), "Idempotency-Key": key})

    def commit(self, batch_id, key, headers=None):
        return self.api.post(f"/v1/imports/{batch_id}/commit",
                             headers={**(headers or self.manager), "Idempotency-Key": key})

    def inventory(self, headers=None):
        response = self.api.get("/v1/lots", headers=headers or self.manager)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def _upload_stock(self, suffix):
        stage = self.stage(f"preview-{suffix}", history=True)
        self.assertEqual(stage.status_code, 201, stage.text)
        preview = stage.json()
        self.assertEqual((preview["lot_count"], preview["received_kg"]), (100, 14_000))
        committed = self.commit(preview["id"], f"commit-{suffix}")
        self.assertEqual(committed.status_code, 200, committed.text)
        return committed.json()

    def test_full_import_twice_keeps_stock_and_ids(self):
        self.assertEqual(self.inventory()["lot_count"], 0)
        first = self._upload_stock("first")
        after_first = self.inventory()
        replay = self.commit(first["id"], "commit-first")
        self.assertEqual(replay.json(), first)
        second = self._upload_stock("second")
        after_second = self.inventory()

        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual((first["added_lots"], first["added_kg"]), (100, 14_000))
        self.assertEqual((second["added_lots"], second["existing_lots"], second["added_kg"]), (0, 100, 0))
        self.assertEqual(after_first, after_second)
        self.assertEqual((after_second["lot_count"], after_second["total_kg"]), (100, 14_000))
        self.assertEqual(after_second["by_bucket_kg"], {"ready": 8_500, "missing": 1_800,
                                                        "held": 1_700, "allocated": 2_000})
        self.assertEqual(self.db.lots.count_documents({}), 100)
        self.assertEqual(self.db.plots.count_documents({}), 100)
        self.assertEqual(self.db.geo_checks.count_documents({}), 100)
        self.assertEqual(self.db.harvest_history.count_documents({}), 200)
        p095 = next(row for row in after_second["items"] if row["plot_code"] == "P095")
        response = self.api.get(f"/v1/plots/{p095['plot_id']}/checks", headers=self.manager)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["check"]["reasons"], ["AREA_MISMATCH"])
        self.assertEqual(len(response.json()["harvest_history"]), 2)
        print(f"B02 impor pertama: {after_first['lot_count']} lot, {after_first['total_kg']} kg. "
              f"Impor kedua: {after_second['lot_count']} lot, {after_second['total_kg']} kg; "
              f"{second['added_lots']} lot baru.")

    def test_invalid_batch_reports_row_and_does_not_stage(self):
        stock = self.stock_csv.replace(b"96.801000,4.639000", b"96.801000,96.639000", 1)
        response = self.stage("invalid", stock=stock)
        self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(response.json()["detail"]["errors"][0]["line"], 2)
        self.assertEqual(self.db.imports.count_documents({}), 0)
        self.assertEqual(self.inventory()["total_kg"], 0)

    def test_conflict_rolls_back_new_farmer_plot_and_lot(self):
        self._upload_stock("initial")
        source = csv.DictReader(StringIO(self.stock_csv.decode("utf-8-sig")))
        row = next(source)
        output = StringIO(newline="")
        writer = csv.DictWriter(output, fieldnames=source.fieldnames)
        writer.writeheader()
        writer.writerow({**row, "farmer_code": "FNEW", "plot_code": "PNEW", "lot_code": "LNEW"})
        writer.writerow({**row, "kg": 101})
        collection = json.loads(self.geojson)
        original = collection["features"][0]
        collection["features"] = [original, {**original, "properties": {**original["properties"], "plot_code": "PNEW"}}]
        stage = self.stage("conflict-file", stock=output.getvalue().encode(), plots=json.dumps(collection).encode())
        self.assertEqual(stage.status_code, 201, stage.text)
        response = self.commit(stage.json()["id"], "conflict-commit")
        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(response.json()["detail"]["code"], "LOT_CHANGED")
        self.assertEqual(self.inventory()["total_kg"], 14_000)
        for collection in (self.db.plots, self.db.farmers, self.db.lots, self.db.geo_checks):
            self.assertEqual(collection.count_documents({}), 100)

    def test_roles_cooperative_scope_and_idempotent_order_revision(self):
        field = self.login("DEMO", "field", "FIELD")
        foreign = self.login("OTHER", "manager", "MANAGER")
        self.assertEqual(self.api.get("/v1/me", headers=field).json()["role"], "FIELD")
        self.assertIs(self.api.get("/v1/me", headers=field).json()["is_demo"], True)
        self.assertEqual(self.stage("field", headers=field).status_code, 403)
        preview = self.stage("scope")
        self.assertEqual(preview.status_code, 201, preview.text)
        self.assertEqual(self.stage("scope").json(), preview.json())
        self.assertEqual(self.commit(preview.json()["id"], "foreign", foreign).status_code, 404)
        self.assertEqual(self.inventory()["lot_count"], 0)
        self.assertEqual(self.commit(preview.json()["id"], "scope-commit").status_code, 200)
        self.assertEqual(self.inventory(foreign)["lot_count"], 0)

        order = json.loads((ROOT / "contoh-integrasi.json").read_bytes())["create_order"]
        headers = {**self.manager, "Idempotency-Key": "order"}
        response = self.api.post("/v1/orders", json=order, headers=headers)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(self.api.post("/v1/orders", json=order, headers=headers).json(), response.json())
        conflict = self.api.post("/v1/orders", json={**order, "target_kg": 5000}, headers=headers)
        self.assertEqual(conflict.status_code, 409)
        url = f"/v1/orders/{response.json()['id']}"
        self.assertEqual(self.api.get(url, headers=foreign).status_code, 404)
        revision_headers = {**self.manager, "Idempotency-Key": "revise", "If-Match": response.headers["ETag"]}
        revised = self.api.patch(url, json={"due_on": "2027-01-01"}, headers=revision_headers)
        self.assertEqual(revised.status_code, 200, revised.text)
        self.assertEqual(revised.json()["version"], 2)
        self.assertEqual(self.api.patch(url, json={"due_on": "2027-01-01"}, headers=revision_headers).json(), revised.json())
        revision_headers["Idempotency-Key"] = "stale"
        self.assertEqual(self.api.patch(url, json={"due_on": "2027-01-01"}, headers=revision_headers).status_code, 409)
        self.assertEqual(self.api.delete("/v1/session", headers=field).status_code, 204)
        self.assertEqual(self.api.get("/v1/me", headers=field).status_code, 401)

"""Pembaca HTTP lokal khusus tes sintetis A03/A05 ke klien C02.

Tidak memuat sesi, keputusan, kontak, unggahan atau penyimpanan server tim.
Hanya menghidangkan proyeksi data uji yang dibekukan sebelum tes berjalan."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from threading import Thread

from agent.a03.service import digest


from api.inventory import inventory


def fixture(store, oid):
    """Hanya satu pesanan sintetis. Bentuk respons mengikuti types.ts PR #4."""
    session = store.db.get(oid)
    source = session["order"]
    draft = source["draft"]
    version = source["version"]
    pending = session["pending"]
    events = session["events"]
    status = "WAITING_DATA"
    allocated = ()
    if session["stage"] == "WAIT_G1":
        sid, lots = store.reader(source)
        if sid != source["snapshot_id"] or digest(lots) != session["source_hash"]:
            raise ValueError("STALE_STATE")
    elif session["stage"] == "WAITING_REPLIES":
        state, order = store.read(oid)
        draft = {k: order.order[k] for k in draft}
        version = state["version"]
        events = state["events"]
        lots = order.lots
        pending = None if state["paused"] or state["inflight"] else state["pending"]
        status = {"WAITING_DATA": "WAITING_DATA", "WAIT_G2": "READY", "ALLOCATED": "ALLOCATED",
                  "WAIT_G3": "ALLOCATED", "PRIVATE": "ALLOCATED", "PUBLISHED": "PUBLISHED",
                  "BLOCKED": "BLOCKED"}[state["stage"]]
        if order.allocation and order.allocation["active"]:
            allocated = order.allocation["plan"]["lot_ids"]
    else:
        raise ValueError("Tahap tidak didukung oleh fixture")
    approvals = []
    if pending:
        gate = pending["gate"]
        if gate not in ("G1", "G2", "G3"):
            raise ValueError("Tahap ini belum memiliki kontrak C02")
        label = {"G1": pending.get("reason"), "G2":"Tinjau alokasi", "G3":"Tinjau paket privat"}
        approvals.append(dict(id="sim-"+pending["subject_id"], order_id=oid, gate=gate,
                              subject_id=pending["subject_id"], revision=pending["revision"],
                              active=True, summary="Simulasi · "+label[gate], due_on=draft["due_on"]))
    return {
        "/v1/me": dict(id="sim-manager", name="Pengurus simulasi", role="MANAGER",
                       cooperative_name="Koperasi sintetis", is_demo=True),
        "/v1/lots": inventory(lots, allocated),
        "/v1/orders": [dict(id=oid, **draft, order_version=version, status=status)],
        "/v1/approvals?active=true": approvals,
        f"/v1/orders/{oid}/events?after_seq=0": [
            {k: event[k] for k in ("seq","tool","result_code","duration_ms","summary","next_action")}
            for event in events
        ],
    }


@contextmanager
def loopback(view):
    """Port sementara. Tanpa CORS, URL lain, mutasi, atau koneksi keluar."""
    bodies = {path: json.dumps(data, allow_nan=False).encode() for path, data in view.items()}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
                return self.send_error(403)
            body = bodies.get(self.path)
            self.send_response(200 if body is not None else 404)
            if body is None:
                body = b'{"code":"NO_FIXTURE","detail":"Rute di luar uji sintetis"}'
            self.send_header("Content-Type","application/json")
            self.send_header("Cache-Control","no-store")
            self.send_header("X-SiapEUDR-Data","synthetic")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval":0.05}, daemon=True)
        worker.start()
        try:
            yield str(server.server_port)
        finally:
            server.shutdown()
            worker.join()

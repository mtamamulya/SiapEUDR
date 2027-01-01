"""Pemeriksaan utuh di localhost. Semua pilihan manusia adalah data uji T03–T10."""
from contextlib import contextmanager
import json
from pathlib import Path
import socket
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from uuid import uuid4

import httpx
import uvicorn

from agent.a01 import inspect_reply
from agent.a04.service import answer
from agent.a05.__main__ import simulate
from api.local import create_app
from api.workspace import Workspace, MANAGER, FIELD
from qa.periksa_openapi import check


@contextmanager
def temporary_api(app):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        config=uvicorn.Config(app,proxy_headers=False,access_log=False,log_level="error",ws="none")
        server=uvicorn.Server(config)
        thread=Thread(target=server.run,kwargs={"sockets":[sock]},daemon=True)
        thread.start()
        try:
            until=monotonic()+15
            while not server.started:
                if monotonic()>until or not thread.is_alive():
                    raise RuntimeError("API lokal gagal dimulai")
                sleep(.03)
            yield sock.getsockname()[1]
        finally:
            server.should_exit=True
            thread.join(5)


def walkthrough(space, http, port):
    node=Path(__file__).with_name("lab_order.mjs")
    proc=subprocess.run(["node",str(node),str(port)],capture_output=True,text=True,timeout=30)
    if proc.returncode:
        raise RuntimeError(proc.stderr)
    oid=json.loads(proc.stdout)["id"]
    records=[]
    def get(path):
        response=http.get("/v1/"+path)
        response.raise_for_status()
        assert response.headers["X-SiapEUDR-Data"]=="synthetic"
        return response.json()
    def log(step):
        order=get("orders/"+oid)
        gates=get("approvals?active=true")
        row=dict(step=step,order_version=order["order_version"],status=order["status"],
                 ready_kg=get("lots")["summary"]["ready"],tasks=int(bool(space.tasks(FIELD,oid))) if step!="DRAFT" else 0,
                 approval=[(g["gate"],g["revision"]) for g in gates])
        records.append(row)
        return row
    def act(gate, choice, status=204):
        response=http.post("/v1/approvals/"+gate["id"]+"/decision",
            headers={"Idempotency-Key":uuid4().hex},json=dict(
                subject_id=gate["subject_id"],revision=gate["revision"],reason="Skenario uji sintetis",
                decision=choice,order_version=get("orders/"+oid)["order_version"]))
        if response.status_code!=status:
            raise AssertionError((response.status_code,response.text))
    def restart():
        space.store.resume(oid,space.store.status(oid)["run_id"])
    log("DRAFT")
    space.confirm(MANAGER,oid,dict(order_id=oid,version=1,decision="CONFIRM"))
    log("A02_CONFIRMED")
    contact,=get("approvals?active=true")
    act(contact,"REJECT")
    assert log("REJECT_CONTACT")["tasks"]==0
    field,=get("approvals?active=true")
    act(field,"APPROVE")
    assert log("APPROVE_FIELD")["tasks"]==1
    tid=space.store.status(oid)["task_id"]
    def simulated_reply(kind):
        def inspect_case(row):
            return space.inspect_case(FIELD, oid, tid, row["id"], row, transport=inspect_reply)
        return simulate(space.store, oid, kind, inspect_case=inspect_case)
    assert simulated_reply("503")== (None,2)
    log("A01_MOCK_503")
    restart()
    assert simulated_reply("OK")==("REQUEST_LOCATION",1)
    assert simulated_reply("OK")==("REQUEST_LOCATION",0)
    restart()
    proofs=[space.submit(FIELD,oid,tid,f"L{i:03d}") for i in range(85,91)]
    assert log("PENDING_REVIEW")["ready_kg"]==8500
    for i,pid in enumerate(proofs,1):
        space.review(MANAGER,oid,pid,"ACCEPT","Validasi contoh sintetis")
        if i in (4,6):
            assert log(f"ACCEPT_{i}")["ready_kg"]==(9500 if i==4 else 10300)
    restart()
    previous,=get("approvals?active=true")
    for choice in ("REQUEST_RESERVE","APPROVE"):
        gate=space.store.status(oid)["pending"]
        space.store.apply(oid,"decision",answer(gate,choice),"MANAGER")
    act(previous,"APPROVE",409)
    log("OLD_G2_409")
    current,=get("approvals?active=true")
    act(current,"APPROVE")
    order=space.store.read(oid)[1]
    space.store.apply(oid,"preview",order.allocation["id"],"MANAGER")
    final=log("PRIVATE_PREVIEW")
    assert final["approval"][0][0]=="G3" and final["ready_kg"]==300
    assert order.result["available_kg"]==10150
    assert order.selected["kg"]==10000 and order.selected["farmer_count"]==88
    return dict(synthetic=True,gemini="MOCK_HTTP",db="SQLite",published=False,records=records,
                candidate_kg=order.result["available_kg"],plan={k:order.selected[k] for k in
                ["ready_on","farmer_count","cost_idr","kg"]},changes=order.delta,
                events=get("orders/"+oid+"/events?after_seq=0"))


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Tes ini membutuhkan assert Python aktif.")
    result=Path(__file__).resolve().parents[1]/"tmp"/"lab"
    result.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as root:
        space=Workspace(Path(root)/"local.sqlite")
        app=create_app(space,writes=True)
        with temporary_api(app) as port, httpx.Client(base_url=f"http://127.0.0.1:{port}",
                                                       trust_env=False,timeout=15) as http:
            report=walkthrough(space,http,port)
            spec=http.get("/openapi.json").raise_for_status().json()
        for filename,data in (("alur",report),("openapi-lab",spec),("rute-tertunda",check(spec))):
            (result/(filename+".json")).write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding="utf8")
        print("Simulasi HTTP berhasil. Pratinjau privat menunggu G3.",report["plan"])

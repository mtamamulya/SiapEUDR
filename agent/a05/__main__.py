"""Demo T10 terisolasi. Tidak memanggil Gemini atau memberi izin di server tim."""
import argparse
import io
from contextlib import ExitStack
import json
import re
import urllib.error
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from langgraph.types import Command
from agent.a01 import cases
from agent.a02.checks import DemoTools,ROOT
from agent.a02.draft import DEMO,SAMPLE
from agent.a02.flow import build
from agent.a03.service import decision
from agent.a04.service import answer
from .recovery import Recovery


def setup(store,oid):
    graph=build(lambda _:dict(SAMPLE),DemoTools(),"MANAGER")
    cfg={"configurable":{"thread_id":oid}}
    graph.invoke(dict(order_id=oid,version=1,text=DEMO),cfg)
    checked=graph.invoke(Command(resume=dict(order_id=oid,version=1,decision="CONFIRM")),cfg)
    s=store.db.begin(checked)
    s=store.db.decide(oid,decision(s["pending"],"REJECT","Gunakan petugas"),"MANAGER")
    store.db.decide(oid,decision(s["pending"],"APPROVE"),"MANAGER")
    store.attach(oid)


def response():
    payload={"action":"REQUEST_LOCATION","flag_old_pin":False,"summary":"Lokasi belum pasti",
             "question":"Di mana titik kebun?"}
    return io.BytesIO(json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(payload)}]}}]}).encode())


def simulate(store,oid,kind):
    def transport(*args,**kwargs):
        if kind=="OK":
            return response()
        if kind=="TIMEOUT":
            raise TimeoutError
        error=urllib.error.HTTPError("mock",int(kind),"simulasi",{},io.BytesIO())
        stack.callback(error.close)
        raise error
    with ExitStack() as stack,patch("urllib.request.urlopen",side_effect=transport) as api,patch("time.sleep"):
        action=store.inspect(oid,"demo-R01",cases()[0],"dummy","gemini-test")
    return action,api.call_count


def demo_step(root,oid,step):
    store=Recovery(root/"demo.sqlite3")
    if step=="pause":
        setup(store,oid)
        result,count=simulate(store,oid,"503")
        if result or count!=2:
            raise RuntimeError("Gangguan tidak terdeteksi")
    elif step=="recover":
        state=store.status(oid)
        if state["paused"]!="HTTP_503":
            raise ValueError("Harus diawali sesi simulasi 503")
        store.resume(oid,state["run_id"])
        if simulate(store,oid,"OK")!=("REQUEST_LOCATION",1):
            raise RuntimeError("Pemulihan gagal")
        state=store.apply(oid,"evidence",["L085","L086","L087","L088"],"MANAGER")
        if state["stage"]!="WAITING_DATA":
            raise RuntimeError("Empat bukti belum mencukupi")
        state=store.apply(oid,"evidence",["L089","L090"],"MANAGER")
        for choice in ("REQUEST_RESERVE","APPROVE","APPROVE"):
            state=store.apply(oid,"decision",answer(state["pending"],choice),"MANAGER")
        if state["stage"]!="ALLOCATED":
            raise RuntimeError("G2 gagal")
    else:
        state=store.status(oid)
        if state["stage"] not in ("ALLOCATED","WAIT_G3"):
            raise ValueError("Perlu G2")
        state=store.resume(oid,state["run_id"])
        if simulate(store,oid,"OK")[1]:
            raise RuntimeError("Balasan diproses dua kali")
        with store.transaction(oid) as (_,order):
            previous=order.history[-1]
        before=state["allocation_id"]
        state=store.apply(oid,"decision",previous,"MANAGER")
        if state["allocation_id"]!=before:
            raise RuntimeError("Alokasi ganda")
        store.apply(oid,"preview",before,"MANAGER")
    state=store.status(oid)
    with store.db.tx() as db:
        tasks=db.execute("SELECT COUNT(*) FROM actions WHERE id=?",(oid,)).fetchone()[0]
    log=store.trace(oid)
    allocations=sum(e["tool"]=="G2" and e["result_code"]=="APPROVE" for e in log)
    if tasks!=1 or allocations!=int(step!="pause"):
        raise RuntimeError("Jumlah tugas atau alokasi tidak sesuai")
    result=dict(simulation=True,source="T10_MOCK_HTTP",thread_id=oid,run_id=state["run_id"],
                stage=state["stage"],paused=state["paused"],task_id=state["task_id"],
                allocation_id=state["allocation_id"],tasks=tasks,allocations=allocations,
                version=state["version"],snapshot_id=state["snapshot_id"],attempts=state["attempts"],
                events=log)
    (root/f"{oid}-{step}.json").write_text(json.dumps(result,indent=2),encoding="utf-8")
    return result


def main():
    p=argparse.ArgumentParser()
    p.add_argument("step",choices=["pause","recover","check"])
    p.add_argument("--order")
    args=p.parse_args()
    oid=args.order or uuid4().hex
    if not re.fullmatch("[0-9a-f]{32}",oid):
        p.error("ID pesanan demo tidak sah")
    root=ROOT/"tmp"/"a05"
    result=demo_step(root,oid,args.step)
    print("SIMULASI T10",oid,result["paused"] or result["stage"],
          "tugas",result["tasks"],"alokasi",result["allocations"])
    print(root/f"{oid}-{args.step}.json")


if __name__=="__main__":
    main()


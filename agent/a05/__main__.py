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

from agent.a01 import cases
from agent.a02.checks import DemoTools,ROOT,run_check
from agent.a02.draft import DEMO,SAMPLE
from agent.a02.flow import build,prepare,decide
from agent.a03.service import decision
from agent.a04.service import answer
from .recovery import Recovery


def checked_order(oid, *, direct=False):
    """Fixture sintetis. Jalur langsung menguji fungsi A02, tanpa menguji graph."""
    confirmation=dict(order_id=oid,version=1,decision="CONFIRM")
    if direct:
        tools=DemoTools()
        state=dict(order_id=oid,version=1,events=[],**prepare(SAMPLE))
        state.update(decide(state,confirmation,"MANAGER"))
        for tool in ("get_inventory","check_documents","check_forest_overlap"):
            state.update(run_check(state,tools,tool))
            if state["stage"]=="BLOCKED":
                raise ValueError("Pemeriksaan sintetis gagal: "+tool)
        return state
    from langgraph.types import Command
    graph=build(lambda _:dict(SAMPLE),DemoTools(),"MANAGER")
    cfg={"configurable":{"thread_id":oid}}
    graph.invoke(dict(order_id=oid,version=1,text=DEMO),cfg)
    return graph.invoke(Command(resume=confirmation),cfg)


def setup(store,oid, *, direct=False):
    s=store.db.begin(checked_order(oid,direct=direct))
    s=store.db.decide(oid,decision(s["pending"],"REJECT","Gunakan petugas"),"MANAGER")
    store.db.decide(oid,decision(s["pending"],"APPROVE"),"MANAGER")
    store.attach(oid)


def response():
    payload={"action":"REQUEST_LOCATION","flag_old_pin":False,"summary":"Lokasi belum pasti",
             "question":"Di mana titik kebun?"}
    return io.BytesIO(json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(payload)}]}}]}).encode())


def simulate(store,oid,kind, *, inspect_case=None):
    def transport(*args,**kwargs):
        if kind=="OK":
            return response()
        if kind=="TIMEOUT":
            raise TimeoutError
        error=urllib.error.HTTPError("mock",int(kind),"simulasi",{},io.BytesIO())
        stack.callback(error.close)
        raise error
    with ExitStack() as stack,patch("urllib.request.urlopen",side_effect=transport) as api,patch("time.sleep"):
        row = cases()[0]
        action = (inspect_case(row) if inspect_case else
                  store.inspect(oid,"demo-R01",row,"dummy","gemini-test"))
    return action,api.call_count


def demo_step(root,oid,step, *, direct=False):
    store=Recovery(root/"demo.sqlite3")
    if step=="pause":
        setup(store,oid,direct=direct)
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
    result=dict(simulation=True,source="T10_MOCK_HTTP",a02="DIRECT" if direct else "LANGGRAPH",
                thread_id=oid,run_id=state["run_id"],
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
    p.add_argument("--direct",action="store_true",help="Fixture A02 langsung, tanpa LangGraph")
    args=p.parse_args()
    oid=args.order or uuid4().hex
    if not re.fullmatch("[0-9a-f]{32}",oid):
        p.error("ID pesanan demo tidak sah")
    root=ROOT/"tmp"/("a05-direct" if args.direct else "a05")
    result=demo_step(root,oid,args.step,direct=args.direct)
    print("SIMULASI T10",result["a02"],oid,result["paused"] or result["stage"],
          "tugas",result["tasks"],"alokasi",result["allocations"])
    print(root/f"{oid}-{args.step}.json")


if __name__=="__main__":
    main()


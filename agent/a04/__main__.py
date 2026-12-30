"""Latihan T06 lokal, terisolasi dari stok dan sesi A03 pengguna."""
import json
import tempfile
from pathlib import Path
from uuid import uuid4
from langgraph.types import Command
from agent.a02.checks import DemoTools,ROOT
from agent.a02.draft import SAMPLE,DEMO
from agent.a02.flow import build as order_flow
from agent.a03.service import DemoService,decision
from .flow import build
from .service import DemoOrder,answer


def fixture():
    oid=uuid4().hex
    cfg={"configurable":{"thread_id":oid}}
    graph=order_flow(lambda _:dict(SAMPLE),DemoTools(),"MANAGER")
    graph.invoke(dict(order_id=oid,version=1,text=DEMO),cfg)
    result=graph.invoke(Command(resume=dict(order_id=oid,version=1,decision="CONFIRM")),cfg)
    with tempfile.TemporaryDirectory() as tmp:
        db=DemoService(Path(tmp)/"g1.db")
        s=db.begin(result)
        s=db.decide(oid,decision(s["pending"],"REJECT","Gunakan petugas"),"MANAGER")
        return db.decide(oid,decision(s["pending"],"APPROVE"),"MANAGER")


def show(s):
    print(s.stage,"| kandidat",s.result["available_kg"],"kg | kurang",s.result["shortfall_kg"],"kg")
    for p in s.result["plans"]:
        print("/".join(p["strategies"]),p["kg"],"kg",p["farmer_count"],"petani, Rp",p["cost_idr"],p["ready_on"])
    if s.delta:
        print("Perubahan",s.delta)


def main():
    print("Simulasi MANAGER. A02 dan G1 memakai skenario tetap. Tidak ada pengiriman eksternal.")
    s=DemoOrder(fixture())
    show(s)
    for ids in (["L085","L086","L087","L088"],["L089","L090"]):
        if input("Terima bukti sintetis "+", ".join(ids)+"? Ketik TERIMA: ").strip().upper()!="TERIMA":
            print("Bukti tetap menunggu tinjauan. Tidak ada alokasi.")
            return
        s.review_evidence(ids,"MANAGER")
        show(s)
    graph=build(s,"MANAGER")
    cfg={"configurable":{"thread_id":s.oid}}
    state=graph.invoke({"order_id":s.oid},cfg)
    while state.get("__interrupt__"):
        p=state["__interrupt__"][0].value
        gate=p["gate"]
        choices={"SETUJU":"APPROVE","TOLAK":"REJECT"}
        if gate=="G2":
            print("G2: alokasikan usulan",s.order["priority"],"versi",s.order["order_version"])
            if not s.reserved_day:
                choices["CADANGAN"]="REQUEST_RESERVE"
        elif gate=="CONFIRM_DATE":
            print("Konfirmasi tenggat empat hari sampai 1 Januari 2027 sebelum G2.")
        else:
            print("G3: pratinjau privat",p["subject_id"])
            print(json.dumps(s.manifest,indent=2))
            print("Terbitkan hanya ke folder demo lokal?")
        cmd=input(" / ".join(choices)+" (Enter berhenti): ").strip().upper()
        if cmd not in choices:
            print("Sesi dihentikan tanpa penerbitan.")
            return
        state=graph.invoke(Command(resume=answer(p,choices[cmd])),cfg)
        if gate!="G3":
            show(s)
    out=ROOT/"tmp"/"a04"/s.oid
    out.mkdir(parents=True,exist_ok=True)
    if s.stage=="PUBLISHED":
        for name,content in s.download("MANAGER").items():
            (out/name).write_bytes(content)
    (out/"log.json").write_text(json.dumps(dict(simulation=True,stage=s.stage,events=s.events,
        decisions=s.history,changes=s.delta),indent=2),encoding="utf-8")
    print("Status akhir",s.stage,"|",out)


if __name__=="__main__":
    main()


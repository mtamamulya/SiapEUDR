"""CLI pengujian G1 tanpa kunci API dan tanpa kontak nyata."""
import argparse
import json
from uuid import uuid4
from langgraph.types import Command
from agent.a02 import flow as a02
from agent.a02.draft import DEMO,SAMPLE
from agent.a02.checks import DemoTools,ROOT
from .flow import build
from .service import DemoService,decision


def start_a02(oid):
    graph=a02.build(lambda _:dict(SAMPLE),DemoTools(),"MANAGER")
    cfg={"configurable":{"thread_id":oid}}
    state=graph.invoke(dict(order_id=oid,version=1,text=DEMO),cfg)
    print("Draf A02",state["draft"])
    if input("Ketik SETUJU untuk memeriksa stok, Enter untuk batal: ").strip().upper()!="SETUJU":
        raise SystemExit("Dibatalkan sebelum pemeriksaan.")
    return graph.invoke(Command(resume=dict(order_id=oid,version=state["version"],decision="CONFIRM")),cfg)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--resume")
    args=parser.parse_args()
    root=ROOT/"tmp"/"a03"
    root.mkdir(parents=True,exist_ok=True)
    service=DemoService(root/"demo.sqlite3")
    oid=args.resume or uuid4().hex
    print("SIMULASI MANAGER | Data sintetis | Tidak ada pesan nyata")
    if not args.resume:
        service.begin(start_a02(oid))
    else:
        service.get(oid)
    print("Lanjutkan sesi ini dengan: python -m agent.a03 --resume",oid)
    graph=build(service,"MANAGER")
    cfg={"configurable":{"thread_id":oid}}
    state=graph.invoke({"order_id":oid},cfg)
    while True:
        session=state["session"]
        path=root/(oid+".json")
        path.write_text(json.dumps(session,indent=2,ensure_ascii=False),encoding="utf-8")
        if not state.get("__interrupt__"):
            print(session["stage"])
            if session["action"]:
                action=session["action"]
                print(action["type"],action["id"],len(action["items"]),"kasus")
            print("Bukti:",path)
            return
        p=state["__interrupt__"][0].value
        print("G1",p["mode"],"revisi",p["revision"],p["reason"])
        print("Kekurangan",session["shortage_kg"],"kg. Potensi",p["potential_kg"],"kg, belum siap.")
        for c in p["cases"]:
            print(c["farmer_id"],c["due_on"],c["potential_kg"],"kg",",".join(c["lot_ids"]))
        answer=input("SETUJU / TOLAK / Enter untuk jeda: ").strip().upper()
        if answer not in ("SETUJU","TOLAK"):
            print("Dijeda. Belum ada aksi.",path)
            return
        reason=input("Alasan singkat tanpa data pribadi: ").strip() if answer=="TOLAK" else ""
        reply=decision(p,"APPROVE" if answer=="SETUJU" else "REJECT",reason)
        state=graph.invoke(Command(resume=reply),cfg)


if __name__=="__main__":
    main()


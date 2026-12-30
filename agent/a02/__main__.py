import argparse
import json
import urllib.error
import uuid
from pathlib import Path
from .flow import build
from .checks import DemoTools,ROOT
from .draft import DEMO,SAMPLE,extract


def main():
    from langgraph.types import Command
    from agent.a01 import config
    ap=argparse.ArgumentParser()
    ap.add_argument("--gemini",action="store_true")
    ap.add_argument("--missing-budget",action="store_true")
    args=ap.parse_args()
    model="fixture"
    text=DEMO
    if args.gemini:
        key,model=config()
        model=model or "gemini-3.6-flash"
        if not key:
            raise SystemExit("GEMINI_API_KEY belum tersedia")
        text=input("Instruksi sintetis (Enter untuk contoh PRD): ").strip() or DEMO
        def parser(value):
            return extract(value,key,model)
    else:
        def parser(value):
            return dict(SAMPLE,budget="" if args.missing_budget else SAMPLE["budget"])
        if args.missing_budget:
            text=DEMO.replace("Anggaran pembelian Rp900 juta. ","")
    print("Mode ekstraksi:",model,"| MANAGER simulasi | layanan lokal K03")
    print(text)
    order="demo-"+uuid.uuid4().hex
    cfg={"configurable":{"thread_id":order}}
    graph=build(parser,DemoTools(),"MANAGER")
    state=graph.invoke(dict(order_id=order,version=1,text=text),cfg)
    while state.get("__interrupt__"):
        gate=state["__interrupt__"][0].value
        print("Versi",gate["version"],"Draf:",json.dumps(gate["draft"],ensure_ascii=False))
        response=dict(order_id=order,version=gate["version"])
        if gate["questions"]:
            patch={k:input(q+" ").strip() for k,q in gate["questions"].items()}
            response.update(decision="EDIT",patch=patch)
        else:
            answer=input("Ketik SETUJU setelah memeriksa draf, UBAH untuk koreksi, atau Enter untuk menolak: ").strip().upper()
            if answer=="UBAH":
                from .draft import FIELDS
                field=input("Kolom ("+", ".join(FIELDS)+"): ").strip()
                response.update(decision="EDIT",patch={field:input("Nilai pengganti: ")})
            else:
                response["decision"]="CONFIRM" if answer=="SETUJU" else "REJECT"
        state=graph.invoke(Command(resume=response),cfg)
    result={k:state.get(k) for k in ("order_id","version","stage","draft","events","snapshot_id","totals")}
    result.update(model=model,services="SIMULATED_K03")
    out=ROOT/"tmp"/"a02"
    out.mkdir(parents=True,exist_ok=True)
    path=out/(order+".json")
    path.write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding="utf-8")
    for event in result["events"]:
        print(event["seq"],event["tool"],event["result_code"],event["summary"],event["next_action"])
    print(result["stage"],result["totals"] or "",path)
    if any(e["result_code"]=="ERROR" for e in result["events"]):
        raise SystemExit("Pemeriksaan gagal. Lihat log.")


if __name__=="__main__":
    try:
        main()
    except urllib.error.HTTPError as exc:
        raise SystemExit(f"Gemini HTTP {exc.code}. Draf tidak dikonfirmasi, pemeriksaan belum berjalan.") from None
    except (OSError,ValueError,KeyError,IndexError,TypeError) as exc:
        raise SystemExit(f"A02 terhenti ({type(exc).__name__}). Periksa layanan dan format masukan.") from None


"""Adaptor lokal A02. Tidak menulis stok, bukti, persetujuan atau hasil GIS."""
import csv
import hashlib
import json
import time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]


class DemoTools:
    layer_version="K03-synthetic"
    def __init__(self):
        self.calls=[]
        self.snapshot_id=None

    def get_inventory(self,order_id,version):
        self.calls.append("get_inventory")
        with (ROOT/"data/stok-demo.csv").open(encoding="utf-8-sig",newline="") as f:
            self.stock={r["lot_code"]:r for r in csv.DictReader(f)}
        ref=json.loads((ROOT/"qa/contoh-snapshot-k03.json").read_text(encoding="utf-8-sig"))
        self.layers={r["plot_id"]:r["geo_status"] for r in ref["lots"]}
        # The QA snapshot represents recovered stock. Initial CSV lots are v1.
        versions={code:1 for code in self.stock}
        self.snapshot_id=hashlib.sha256(json.dumps([order_id,version,self.stock,self.layers,versions],
                                                  sort_keys=True).encode()).hexdigest()[:16]
        lots=[dict(lot_id=k,version=versions[k],kg=int(r["kg"]),reserved=bool(r["reserved_ref"]),
                   plot_id=r["plot_code"],commodity=r["commodity"],grade=r["grade"])
              for k,r in self.stock.items()]
        return dict(snapshot_id=self.snapshot_id,lots=lots,total_kg=sum(r["kg"] for r in lots))

    def check_documents(self,snapshot_id,lot_ids):
        self.calls.append("check_documents")
        if not self.snapshot_id or snapshot_id!=self.snapshot_id:
            raise ValueError("Snapshot kedaluwarsa")
        return {k:self.stock[k]["evidence_state"] for k in lot_ids}

    def check_forest_overlap(self,plot_ids,layer_version):
        self.calls.append("check_forest_overlap")
        if layer_version!=self.layer_version:
            raise ValueError("Versi layer berbeda")
        return {k:dict(status=self.layers.get(k,"UNKNOWN"),overlap_ha=None,coverage=None,
                       reason="Status sintetis K03. Luas dan cakupan belum tersedia.") for k in plot_ids}


def summarize(lots,docs,geo,draft):
    counts=dict(ready_kg=0,missing_kg=0,held_kg=0,reserved_kg=0,other_kg=0)
    for r in lots:
        evidence=docs.get(r["lot_id"])
        if r["reserved"]:
            k="reserved_kg"
        elif (r["commodity"],r["grade"])!=(draft["commodity"],draft["grade"]):
            k="other_kg"
        elif (r.get("held", False) or r.get("risk_flag", "CLEAR") != "CLEAR"
              or geo.get(r["plot_id"], {}).get("status") != "CLEAR"):
            k="held_kg"
        elif evidence=="MISSING":
            k="missing_kg"
        elif evidence=="COMPLETE":
            k="ready_kg"
        else:
            k="held_kg"
        counts[k]+=r["kg"]
    counts["shortage_kg"]=max(0,draft["target_kg"]-counts["ready_kg"])
    return counts


def run_check(state,tools,name):
    if not authorized(state):
        raise PermissionError("Konfirmasi MANAGER untuk versi ini diperlukan")
    log=state.get("events",[])
    names=["get_inventory","check_documents","check_forest_overlap"]
    done=[e["tool"] for e in log]
    # Stok selalu pertama. Dokumen dan peta boleh ditukar karena keduanya hanya membutuhkan stok.
    if name not in names or name in done or (name==names[0])!=(not done):
        raise ValueError("Urutan alat tidak valid")
    left=[n for n in names if n not in done and n!=name]
    start=time.monotonic()
    try:
        if name==names[0]:
            inv=tools.get_inventory(state["order_id"],state["version"])
            update=dict(snapshot_id=inv["snapshot_id"],lots=inv["lots"])
            summary=f"{len(inv['lots'])} lot, {inv['total_kg']} kg"
        elif name==names[1]:
            docs=tools.check_documents(state["snapshot_id"],[r["lot_id"] for r in state["lots"]])
            update=dict(documents=docs)
            summary=f"{list(docs.values()).count('MISSING')} lot kurang bukti"
        else:
            geo=tools.check_forest_overlap(sorted({r["plot_id"] for r in state["lots"]}),tools.layer_version)
            update=dict(geo=geo)
            summary=f"{sum(g['status']!='CLEAR' for g in geo.values())} kebun ditahan untuk ditinjau"
        next_action=left[0] if left else None
        if not left:
            known={**state,**update}
            totals=summarize(known["lots"],known["documents"],known["geo"],known["draft"])
            phase="WAITING_DATA" if totals["shortage_kg"] else "READY"
            update.update(totals=totals,stage=phase)
            summary=f"{totals['ready_kg']} kg siap awal, kurang {totals['shortage_kg']} kg"
            next_action="REVIEW_SHORTAGE" if phase=="WAITING_DATA" else "REVIEW_PLAN"
        code="OK"
    except (OSError,KeyError,ValueError,TypeError):
        code,summary,next_action="ERROR","Data atau layanan perlu diperiksa","REVIEW"
        update=dict(stage="BLOCKED")
    event=dict(seq=len(log)+1,tool=name,result_code=code,duration_ms=round(1000*(time.monotonic()-start)),
               summary=summary,next_action=next_action)
    return dict(**update,events=log+[event])


def subject(state):
    return {k:state[k] for k in ("order_id","version","draft")}


def authorized(state):
    return (state.get("stage")=="CHECKING" and not state.get("missing",True)
            and state.get("confirmation")==dict(**subject(state),role="MANAGER",decision="CONFIRM"))


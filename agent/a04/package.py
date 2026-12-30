"""Proyeksi simulasi untuk antarmuka ekspor K04 milik ketua."""
import csv
import json
from agent.a02.checks import ROOT


def inputs(s):
    order=s.order
    aid=s.allocation["id"]
    a=dict(order,simulation=True,status="ACTIVE",order_id=s.oid,order_code="GYO-"+s.oid[:10].upper(),
           allocation_id=aid,allocation_code="AL-"+aid[:12].upper(),approval_id=s.allocation["approval_id"],
           allocation_version=1,revision=1,origin="Aceh Tengah, Aceh",items=[])
    with (ROOT/"data/stok-demo.csv").open(encoding="utf-8-sig",newline="") as f:
        raw={r["lot_code"]:r for r in csv.DictReader(f)}
    index={r["lot_id"]:r for r in s.lots}
    for uid in s.allocation["plan"]["lot_ids"]:
        lot=index[uid]
        row=raw[uid]
        if (lot["plot_id"],lot["farmer_id"],lot["kg"])!=(row["plot_code"],row["farmer_code"],int(row["kg"])):
            raise ValueError("Data lot tidak cocok")
        a["items"].append(dict(lot,plot_code=lot["plot_id"],farmer_code=lot["farmer_id"],
                            harvest_date=row["harvest_date"],active_allocation_id=aid,
                            current_version=lot["lot_version"]))
    audit=[]
    def record(time,role,action,version):
        audit.append(dict(at=f"{order['start_on']}T{time}:00+07:00",role=role,action=action,
                          order_id=s.oid,order_version=version))
    v=s.source["version"]
    record("08:05","MANAGER","ORDER_CONFIRMED",v)
    if s.mode=="FIELD_TASK":
        record("08:15","MANAGER","G1_REJECTED",v)
        record("08:20","MANAGER","G1_FIELD_APPROVED",v)
    record("09:10","FIELD","EVIDENCE_RECEIVED",v)
    record("09:30","MANAGER","EVIDENCE_ACCEPTED",v)
    if s.reserved_day:
        record("09:31","MANAGER","RESERVE_DAY",order["order_version"])
    record("09:32","SYSTEM","REPLANNED",order["order_version"])
    record("09:45","MANAGER","G2_APPROVED",order["order_version"])
    audit[-1].update(allocation_id=aid,approval_id=a["approval_id"],allocation_version=1)
    plots=json.loads((ROOT/"data/kebun-demo.geojson").read_text(encoding="utf-8-sig"))
    return a,plots,audit


def create_preview(s):
    from export import build_package
    return build_package(*inputs(s))


def files_for_download(package,approval,current):
    from export import files_for_download as verify
    return verify(package,approval,current)

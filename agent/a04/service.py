"""Adaptor simulasi per pesanan. Transaksi produksi tetap tanggung jawab API Riki."""
from copy import deepcopy
from datetime import date,timedelta
from threading import RLock
from time import perf_counter
from uuid import uuid4
from planner import plan_lots,check_plan
from agent.a03.service import read_demo,digest


def compare_plans(old,new):
    before,after=set(old["lot_ids"]),set(new["lot_ids"])
    return dict(lot_keluar=sorted(before-after),lot_masuk=sorted(after-before),
                selisih_biaya_idr=new["cost_idr"]-old["cost_idr"],
                selisih_petani=new["farmer_count"]-old["farmer_count"])


def answer(gate,decision,reason=""):
    return {**gate,"decision":decision,"reason":reason}


class DemoOrder:
    def __init__(self,session,reader=read_demo):
        if session["stage"]!="WAITING_REPLIES" or not session["action"]:
            raise ValueError("Tindak lanjut G1 belum disetujui")
        self.source=deepcopy(session["order"])
        self.oid=self.source["order_id"]
        self.reader=reader
        self.mode=session["action"]["type"]
        self.candidates={lot for c in session["action"]["items"] for lot in c["lot_ids"]}
        self.order=dict(self.source["draft"],order_version=self.source["version"])
        self.excluded_sets=[]
        self.accepted=set()
        self.events=[]
        self.history=[]
        self.gate_revision=0
        self.receipts={}
        self.lock=RLock()
        self.pending=self.selected=self.delta=self.allocation=self.package=self.approval=None
        self.reserved_day=False
        self.stage="WAITING_DATA"
        self._recalculate()

    def event(self,tool,status,summary,started):
        self.events.append(dict(seq=len(self.events)+1,tool=tool,result_code=status,
                                duration_ms=round((perf_counter()-started)*1000),
                                summary=summary,next_action=self.stage))

    def snapshot(self):
        sid,lots=self.reader(self.source)
        for lot in lots:
            if lot["lot_id"] in self.accepted and lot["evidence_state"]=="MISSING":
                lot.update(evidence_state="COMPLETE",lot_version=lot["lot_version"]+1)
            lot["eligible"]=(lot["evidence_state"]=="COMPLETE" and lot["geo_status"]=="CLEAR"
                             and lot["physically_separate"] is True and not lot["reserved_ref"]
                             and lot["risk_flag"]=="CLEAR")
        return digest([sid,lots,self.order["order_version"],self.order["due_on"]]),lots

    def issue(self,gate):
        self.gate_revision+=1
        self.stage="WAIT_"+gate
        self.pending=dict(gate=gate,subject_id=uuid4().hex,order_id=self.oid,
                          revision=self.gate_revision,order_version=self.order["order_version"],
                          snapshot_id=self.order["snapshot_id"])

    def optimize_order(self,order_id,snapshot_id,excluded_sets):
        if order_id!=self.oid or snapshot_id!=self.order["snapshot_id"]:
            raise ValueError("STALE_PLAN")
        return plan_lots(self.order,self.lots,excluded_sets)

    def _recalculate(self):
        if self.allocation is not None:
            raise ValueError("Alokasi aktif harus dilepas oleh server")
        start=perf_counter()
        previous=self.selected
        self.pending=self.selected=self.delta=None
        self.stage="BLOCKED"
        sid,self.lots=self.snapshot()
        self.order["snapshot_id"]=sid
        self.result=self.optimize_order(self.oid,sid,self.excluded_sets)
        strategy=self.order["priority"]
        if any(strategy in p["strategies"] for p in self.result["plans"]):
            self.selected=check_plan(self.order,self.lots,self.result,strategy)
            self.issue("G2")
            if previous:
                self.delta=compare_plans(previous,self.selected)
        elif self.result["shortfall_kg"] and self.candidates-self.accepted:
            self.stage="WAITING_DATA"
        self.event("optimize_order",self.result["solver_status"],
                   f"{self.result['available_kg']} kg kandidat, kurang {self.result['shortfall_kg']} kg",start)
        if self.delta:
            days=(date.fromisoformat(self.selected["ready_on"])-date.fromisoformat(previous["ready_on"])).days
            self.event("compare_plans","OK",
                       f"Tanggal siap {previous['ready_on']} ke {self.selected['ready_on']} ({days:+d} hari). "
                       f"Selisih biaya Rp{self.delta['selisih_biaya_idr']:+d}, "
                       f"petani {self.delta['selisih_petani']:+d}. "
                       f"Keluar {', '.join(self.delta['lot_keluar'])}. Masuk {', '.join(self.delta['lot_masuk'])}.",start)

    def review_evidence(self,ids,role):
        with self.lock:
            if role!="MANAGER":
                raise PermissionError("Hanya MANAGER")
            if self.stage!="WAITING_DATA" or not ids or not set(ids)<=self.candidates-self.accepted:
                raise ValueError("Bukti tidak sesuai tugas aktif")
            self.accepted.update(ids)
            self._recalculate()

    def fresh(self):
        sid,lots=self.snapshot()
        if sid!=self.order["snapshot_id"]:
            raise ValueError("STALE_PLAN")
        active=check_plan(self.order,lots,self.result,self.order["priority"])
        if active!=self.selected:
            raise ValueError("STALE_PLAN")
        return active

    def decide(self,body,role):
        with self.lock:
            if role!="MANAGER":
                raise PermissionError("Hanya MANAGER")
            if not isinstance(body,dict):
                raise ValueError("Format keputusan salah")
            token=body.get("subject_id")
            if token in self.receipts:
                if self.receipts[token]!=body:
                    raise ValueError("Keputusan lama berbeda")
                return self.stage
            choice=body.get("decision")
            reason=body.get("reason","")
            if (not self.pending or not isinstance(reason,str) or len(reason)>250 or
                digest(body)!=digest(answer(self.pending,choice,reason))):
                raise ValueError("Gerbang atau revisi kedaluwarsa")
            gate=self.pending["gate"]
            started=perf_counter()
            if gate=="G2" and choice=="REQUEST_RESERVE" and not self.reserved_day:
                self.issue("CONFIRM_DATE")
            elif gate=="CONFIRM_DATE" and choice in ("APPROVE","REJECT"):
                if choice=="APPROVE":
                    due=date.fromisoformat(self.order["due_on"])-timedelta(days=1)
                    if due<date.fromisoformat(self.order["start_on"]):
                        raise ValueError("Tenggat tidak valid")
                    self.order.update(due_on=due.isoformat(),order_version=self.order["order_version"]+1,
                                      replacement=True)
                    self.reserved_day=True
                    self.excluded_sets=[]
                    self._recalculate()
                else:
                    self.issue("G2")
            elif gate=="G2" and choice=="REJECT":
                self.excluded_sets.append(list(self.selected["lot_ids"]))
                self._recalculate()
            elif gate=="G2" and choice=="APPROVE":
                plan=self.fresh()
                self.allocation=dict(id=uuid4().hex,approval_id=token,plan=deepcopy(plan),
                                     snapshot_id=self.order["snapshot_id"],active=True)
                self.pending=None
                self.stage="ALLOCATED"
            elif gate=="G3" and choice=="REJECT":
                self.pending=None
                self.stage="PRIVATE"
            elif gate=="G3" and choice=="APPROVE":
                self.fresh()
                self._publish()
                self.pending=None
                self.stage="PUBLISHED"
            else:
                raise ValueError("Keputusan tidak tersedia")
            self.receipts[token]=deepcopy(body)
            self.history.append(deepcopy(body))
            self.event(gate,choice,reason or gate,started)
            return self.stage

    def preview_package(self,allocation_id):
        with self.lock:
            if self.stage!="ALLOCATED" or self.allocation["id"]!=allocation_id or not self.allocation["active"]:
                raise PermissionError("G2 belum aktif")
            self.fresh()
            started=perf_counter()
            from .package import create_preview
            self.package=create_preview(self)
            self.preview_id=allocation_id
            self.manifest=deepcopy(self.package["manifest"])
            self.issue("G3")
            self.pending["allocation_id"]=allocation_id
            self.pending["manifest_hash"]=digest(self.manifest)
            self.event("preview_package","PREVIEW","Pratinjau privat tersedia",started)
            return self.pending["subject_id"]

    def current(self):
        fields=("order_code","order_version","allocation_code","allocation_version","revision")
        if (self.allocation["id"]!=self.preview_id or self.allocation["plan"]!=self.selected or
            self.allocation["snapshot_id"]!=self.order["snapshot_id"]):
            raise PermissionError("Alokasi berubah")
        return dict(**{k:self.manifest[k] for k in fields},active=self.allocation["active"],checks_current=True)

    def _publish(self):
        from .package import files_for_download
        if self.package["status"]!="PREVIEW" or digest(self.package["manifest"])!=self.pending["manifest_hash"]:
            raise PermissionError("Manifest berubah")
        current=self.current()
        approval=dict(**current,gate="G3",status="APPLIED",role="MANAGER",files=deepcopy(self.manifest["files"]))
        published=dict(self.package,status="PUBLISHED")
        files_for_download(published,approval,current)
        self.approval=approval
        self.package=published

    def download(self,role):
        with self.lock:
            if role!="MANAGER" or self.stage!="PUBLISHED":
                raise PermissionError("Unduhan belum diizinkan")
            self.fresh()
            from .package import files_for_download
            return files_for_download(self.package,self.approval,self.current())




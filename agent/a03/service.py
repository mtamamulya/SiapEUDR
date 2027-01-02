"""Simulasi layanan Riki. SQLite lokal hanya untuk checkpoint dan aksi tiruan."""
from contextlib import closing, contextmanager
from datetime import date, timedelta
import hashlib
import json
import sqlite3
from time import perf_counter
from uuid import uuid4

from agent.a02.checks import DemoTools
from planner import plan_lots, prioritize_evidence


def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()


def read_demo(order, api=None):
    """Sumber baca-saja K03. Keterpisahan fisik adalah asumsi fixture tim."""
    if api is None:
        api=DemoTools()
    inv=api.get_inventory(order["order_id"],order["version"])
    start=date.fromisoformat(order["draft"]["start_on"])
    lots=[]
    for row in inv["lots"]:
        code=row["lot_id"]
        r=api.stock[code]
        lots.append(dict(lot_id=code,lot_code=code,farmer_id=r["farmer_code"],
                         plot_id=r["plot_code"],grade=r["grade"],commodity=r["commodity"],
                         kg=row["kg"],price_idr_kg=int(r["price_idr_kg"]),
                         ready_on=(start+timedelta(days=int(r["ready_day"])-1)).isoformat(),
                         lot_version=row["version"],eligible=False,physically_separate=True,
                         evidence_state=r["evidence_state"],risk_flag=r["risk_flag"],
                         geo_status=api.layers.get(r["plot_code"],"UNKNOWN"),
                         reserved_ref=r["reserved_ref"]))
    return inv["snapshot_id"],lots


def draft_recovery(snapshot_id,mode,item_ids,due_at):
    if mode not in ("CONTACT","FIELD") or not item_ids or len(set(item_ids))!=len(item_ids):
        raise ValueError("Draf G1 tidak valid")
    return dict(snapshot_id=snapshot_id,mode=mode,item_ids=item_ids,due_at=due_at)


def check_followup(order,lots,prospects,farmer_ids):
    """Tolak daftar yang tidak dikenal atau tidak cukup untuk menghasilkan rencana lot."""
    known={c["farmer_id"]:c for c in prospects}
    if not farmer_ids or len(set(farmer_ids))!=len(farmer_ids) or set(farmer_ids)-known.keys():
        raise ValueError("Pilih kode petani dari calon_petani, tanpa ganda.")
    cases=[c for c in prospects if c["farmer_id"] in farmer_ids]
    chosen={lot for c in cases for lot in c["lot_ids"]}
    trial=[dict(r,evidence_state="COMPLETE" if r["lot_id"] in chosen else r["evidence_state"],
                eligible=(r["evidence_state"]=="COMPLETE" or r["lot_id"] in chosen) and r["geo_status"]=="CLEAR"
                and r["physically_separate"] is True and not r["reserved_ref"] and r["risk_flag"]=="CLEAR")
           for r in lots]
    draft=order["draft"]
    result=plan_lots(dict(draft,order_version=order["version"],snapshot_id=order["snapshot_id"]),trial,[])
    if result["shortfall_kg"]:
        raise ValueError(f"Masih kurang {result['shortfall_kg']} kg walau semua bukti diterima. Tambah petani.")
    if not any(draft["priority"] in p["strategies"] for p in result["plans"]):
        raise ValueError("Kombinasi lot utuh tidak mencapai target. Pilih susunan petani lain.")
    return cases


def propose(state,mode,reason=None,model=None):
    order=state["order"]
    cases=state["cases"]
    draft=draft_recovery(order["snapshot_id"],mode,[c["farmer_id"] for c in cases],
                         order["draft"]["due_on"])
    return dict(**draft,gate="G1",order_id=order["order_id"],order_version=order["version"],
                subject_id=uuid4().hex,revision=len(state["history"])+1,
                cases=cases,potential_kg=sum(c["potential_kg"] for c in cases),
                **(dict(model=model) if model else {}),
                reason=reason or ("Kekurangan bukti dapat ditindaklanjuti." if mode=="CONTACT" else
                        "Kontak ditolak. Usulkan satu daftar petugas tanpa pesan langsung."))


def decision(pending,choice,reason=""):
    return dict(**{k:pending[k] for k in ("gate","order_id","order_version","revision","subject_id")},
                decision=choice,reason=reason)


def log(s,tool,result,summary,next_action,start,**extra):
    s["events"].append(dict(seq=len(s["events"])+1,tool=tool,result_code=result,
        duration_ms=round((perf_counter()-start)*1000),summary=summary,next_action=next_action,**extra))


class DemoService:
    def __init__(self,path,reader=read_demo):
        self.path=path
        self.reader=reader
        with self.tx() as db:
            db.execute("CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, body TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS actions (id TEXT PRIMARY KEY, subject TEXT UNIQUE, body TEXT NOT NULL)")

    @contextmanager
    def tx(self):
        with closing(sqlite3.connect(self.path,timeout=5)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            yield db

    def get(self,order_id):
        with self.tx() as db:
            row=db.execute("SELECT body FROM sessions WHERE id=?",(order_id,)).fetchone()
            if not row:
                raise KeyError("Pesanan belum tersedia")
            return json.loads(row[0])

    def begin(self,a02,plan=None):
        start=perf_counter()
        if a02["stage"]!="WAITING_DATA" or a02["totals"]["shortage_kg"]<=0:
            raise ValueError("A02 belum menghasilkan kekurangan stok")
        order={k:a02[k] for k in ("order_id","version","draft","snapshot_id")}
        oid=order["order_id"]
        with self.tx() as db:
            old=db.execute("SELECT body FROM sessions WHERE id=?",(oid,)).fetchone()
            if old:
                saved=json.loads(old[0])
                if saved["order"]!=order:
                    raise ValueError("Versi pesanan berbeda")
                return saved
            sid,lots=self.reader(order)
            if sid!=order["snapshot_id"]:
                raise ValueError("Snapshot berubah. Jalankan A02 kembali.")
            cases=prioritize_evidence(order["draft"],lots)
            s=dict(thread_id=oid,run_id=uuid4().hex,order=order,source_hash=digest(lots),
                   shortage_kg=a02["totals"]["shortage_kg"],cases=cases,prospects=cases,rejected=[],pending=None,
                   history=[],events=list(a02["events"]),action=None,stage="BLOCKED")
            if plan:
                self.follow(s,plan,lots,start)
            elif cases:
                s.update(stage="WAIT_G1",pending=propose(s,"CONTACT"))
                log(s,"draft_recovery","WAIT_G1",s["pending"]["reason"],"MANAGER",start)
            else:
                log(s,"prioritize_evidence","BLOCKED","Tidak ada bukti yang dapat dipulihkan.","REVIEW",start)
            db.execute("INSERT INTO sessions VALUES (?,?)",(oid,json.dumps(s)))
            return s

    @staticmethod
    def follow(s,plan,lots,start):
        """Terapkan usulan Gemini sesudah diperiksa ulang pada stok terbaru."""
        for e in plan["events"]:
            s["events"].append(dict(e,seq=len(s["events"])+1))
        if plan["mode"] is None:
            s.update(stage="BLOCKED",pending=None)
            return
        s["cases"]=check_followup(s["order"],lots,s["prospects"],plan["farmer_ids"])
        s.update(stage="WAIT_G1",pending=propose(s,plan["mode"],plan["reason"],plan["model"]))
        names="Kontak" if plan["mode"]=="CONTACT" else "Kunjungan petugas"
        log(s,"propose_contact" if plan["mode"]=="CONTACT" else "propose_field_visit","WAIT_G1",
            f"{names} untuk {len(s['cases'])} petani, potensi {s['pending']['potential_kg']} kg",
            "MANAGER",start,reason=plan["reason"],model=plan["model"])

    def decide(self,oid,body,role,plan=None):
        # Dalam integrasi, peran harus berasal dari sesi server, bukan kolom form.
        if role!="MANAGER":
            raise PermissionError("Khusus MANAGER")
        if not isinstance(body,dict) or body.get("decision") not in ("APPROVE","REJECT"):
            raise ValueError("Keputusan tidak sah")
        # JSON true dan 1.0 sama dengan 1 dalam perbandingan Python.
        if any(type(body.get(k)) is not int for k in ("order_version","revision")):
            raise ValueError("Versi dan revisi G1 harus bilangan bulat")
        reason=body.get("reason","")
        if not isinstance(reason,str) or len(reason)>250:
            raise ValueError("Alasan tidak valid")
        start=perf_counter()
        with self.tx() as db:
            row=db.execute("SELECT body FROM sessions WHERE id=?",(oid,)).fetchone()
            if not row:
                raise KeyError(oid)
            s=json.loads(row[0])
            for item in s["history"]:
                if item["subject_id"]==body.get("subject_id"):
                    if item==body:
                        return s
                    raise ValueError("G1 lama tidak berlaku")
            p=s["pending"]
            if not p or s["stage"]!="WAIT_G1" or body!=decision(p,body["decision"],reason):
                raise ValueError("Periksa gerbang, subjek, versi dan revisi")
            sid,lots=self.reader(s["order"])
            s["pending"]=None
            if sid!=p["snapshot_id"] or digest(lots)!=s["source_hash"]:
                s["stage"]="BLOCKED"
                log(s,"recheck_snapshot","STALE","Stok berubah. G1 dibatalkan.","RERUN_A02",start)
            elif body["decision"]=="REJECT":
                s["history"].append(body)
                s["rejected"].append(dict(mode=p["mode"],farmer_ids=p["item_ids"],reason=reason))
                retry=bool(plan) or p["mode"]=="CONTACT"
                log(s,"G1","REJECT","Draf dihentikan.","REPLAN" if retry else "REVIEW",start)
                if plan:
                    s["run_id"]=uuid4().hex
                    self.follow(s,plan,lots,start)
                elif retry:
                    s["run_id"]=uuid4().hex
                    s["pending"]=propose(s,"FIELD")
                    log(s,"draft_recovery","WAIT_G1",s["pending"]["reason"],"MANAGER",start)
                else:
                    s["stage"]="BLOCKED"
            else:
                s["history"].append(body)
                field=p["mode"]=="FIELD"
                action=dict(id=uuid4().hex,subject_id=p["subject_id"],
                            type="FIELD_TASK" if field else "SIMULATED_CONTACT_BATCH",
                            items=p["cases"],simulated=True)
                db.execute("INSERT INTO actions VALUES (?,?,?)",(oid,p["subject_id"],json.dumps(action)))
                s.update(action=action,stage="WAITING_REPLIES")
                log(s,"G1","APPROVE","Pengurus menyetujui revisi aktif.","EXECUTE",start)
                log(s,action["type"],"OK",f"{len(action['items'])} kasus simulasi.","WAITING_REPLIES",start)
            db.execute("UPDATE sessions SET body=? WHERE id=?",(json.dumps(s),oid))
            return s


"""Checkpoint JSON lokal dan adaptor A03/A04. Tidak menyimpan kredensial model."""
import base64
import json
import time
import urllib.error
from contextlib import contextmanager
from pathlib import Path
from threading import RLock
from uuid import uuid4

from agent import a01
from agent.a03.service import DemoService, digest, read_demo
from agent.a04.service import DemoOrder


def encode(order):
    data={k:v for k,v in vars(order).items() if k not in {"lock","reader"}}
    return json.dumps(data,default=lambda obj: sorted(obj) if isinstance(obj,set)
        else {"_bytes":base64.b64encode(obj).decode("ascii")},allow_nan=False)


def decode(raw,reader):
    def unpack(item):
        return base64.b64decode(item["_bytes"],validate=True) if set(item)=={"_bytes"} else item
    order=DemoOrder.__new__(DemoOrder)
    vars(order).update(json.loads(raw,object_hook=unpack))
    order.reader=reader
    order.lock=RLock()
    order.accepted=set(order.accepted)
    order.candidates=set(order.candidates)
    return order


def event(state,tool,code,summary,start,next_action):
    log=state["events"]
    log.append(dict(seq=len(log)+1,tool=tool,result_code=code,
        duration_ms=round((time.perf_counter()-start)*1000),
        summary=summary,next_action=next_action))


def reserve(state):
    if state["calls"]>=8:
        raise RuntimeError("Batas delapan panggilan per giliran")
    state["calls"]+=1


def sync(state,order):
    state.update(version=order.order["order_version"],snapshot_id=order.order["snapshot_id"],
                 stage=order.stage,pending=order.pending,
                 allocation_id=order.allocation["id"] if order.allocation else None)
    for e in order.events[state["cursor"]:]:
        state["events"].append(dict(e,seq=len(state["events"])+1,
                                  summary=e["tool"] if e["tool"] in {"G2","G3","CONFIRM_DATE"} else e["summary"]))
    state["cursor"]=len(order.events)


class Recovery:
    """Satu transaksi lokal per perubahan. Adapter server wajib baca ulang saat pulih."""
    def __init__(self,path,reader=read_demo,*,service_factory=DemoService):
        self.path=Path(path)
        self.path.parent.mkdir(parents=True,exist_ok=True)
        self.db=service_factory(self.path,reader)
        self.reader=reader
        with self.db.tx() as db:
            db.execute("CREATE TABLE IF NOT EXISTS checkpoints (id TEXT PRIMARY KEY, state TEXT, payload TEXT)")

    @staticmethod
    def source(db,oid):
        row=db.execute("SELECT body FROM sessions WHERE id=?",(oid,)).fetchone()
        task=db.execute("SELECT body FROM actions WHERE id=?",(oid,)).fetchone()
        if not row or not task:
            raise ValueError("G1 belum selesai")
        session=json.loads(row[0])
        if session["stage"]!="WAITING_REPLIES" or session["action"]!=json.loads(task[0]):
            raise ValueError("Status tugas berubah")
        return session

    def attach(self,oid):
        with self.db.tx() as db:
            session=self.source(db,oid)
            if db.execute("SELECT 1 FROM checkpoints WHERE id=?",(oid,)).fetchone():
                return
            source=session["order"]
            sid,lots=self.reader(source)
            if sid!=source["snapshot_id"] or digest(lots)!=session["source_hash"]:
                raise ValueError("Snapshot G1 berubah")
            # Gunakan pembacaan yang baru diverifikasi, termasuk versi setiap lot.
            order=DemoOrder(session,lambda _: (sid,lots))
            order.reader=self.reader
            state=dict(thread_id=oid,run_id=uuid4().hex,task_id=session["action"]["id"],
                source_hash=digest(session),completed={},calls=1,attempts=0,cursor=0,
                rejected=[r["reason"] for r in session["history"] if r["decision"]=="REJECT"],
                events=session["events"],paused=None,inflight=None)
            sync(state,order)
            db.execute("INSERT INTO checkpoints VALUES (?,?,?)",(oid,json.dumps(state),encode(order)))

    def _load(self,db,oid):
        session=self.source(db,oid)
        saved=db.execute("SELECT state,payload FROM checkpoints WHERE id=?",(oid,)).fetchone()
        if not saved:
            raise ValueError("Sesi belum terdaftar")
        state=json.loads(saved[0])
        order=decode(saved[1],self.reader)
        if (state["source_hash"]!=digest(session) or order.oid!=oid or
                state["thread_id"]!=oid or state["task_id"]!=session["action"]["id"] or
                order.stage!=state["stage"] or order.pending!=state["pending"] or
                state["allocation_id"]!=(order.allocation["id"] if order.allocation else None) or
                order.snapshot()[0]!=state["snapshot_id"] or
                order.order["order_version"]!=state["version"]):
            raise ValueError("STALE_STATE: periksa ulang tugas, stok dan versi")
        return state,order

    def read(self,oid):
        """Salinan untuk pemeriksaan lokal tanpa menyimpan ulang checkpoint."""
        with self.db.tx() as db:
            return self._load(db,oid)

    @contextmanager
    def transaction(self,oid):
        with self.db.tx() as db:
            state,order=self._load(db,oid)
            yield state,order
            sync(state,order)
            db.execute("UPDATE checkpoints SET state=?,payload=? WHERE id=?",
                       (json.dumps(state),encode(order),oid))

    def status(self,oid):
        return self.read(oid)[0]

    def resume(self,oid,run_id):
        with self.transaction(oid) as (state,_):
            if state["run_id"]!=run_id:
                raise ValueError("Giliran kedaluwarsa")
            state.update(run_id=uuid4().hex,calls=0,attempts=0,paused=None,inflight=None)
            event(state,"resume","OK","Status layanan diperiksa ulang",time.perf_counter(),state["stage"])
            return state

    def inspect(self,oid,reply_id,row,key,model,*,task_id=None,context_provider=None,inspector=None,
                reviewed=None):
        """Panggilan baca A01 saja. Dua upaya di dalam inspect_reply, tanpa retry berlapis."""
        if (not isinstance(reply_id,str) or not reply_id.strip() or not isinstance(row,dict)
                or not isinstance(row.get("balasan"),str) or not row["balasan"].strip()):
            raise ValueError("Balasan atau ID tidak lengkap")
        ident="reply:"+reply_id
        signature=digest(row)
        with self.transaction(oid) as (s,order):
            if task_id is not None and s["task_id"]!=task_id:
                raise PermissionError("Tugas tidak cocok")
            if ident in s["completed"]:
                entry=s["completed"][ident]
                if entry["hash"]!=signature:
                    raise ValueError("ID balasan digunakan ulang")
                return entry["action"]
            if s["paused"] or s["inflight"]:
                raise RuntimeError("Lanjutkan sesi lebih dahulu")
            if order.stage!="WAITING_DATA":
                raise ValueError("Bukan tahap klarifikasi")
            if not any(lot["plot_id"]==row.get("plot_code") and lot["lot_id"] in order.candidates
                       and lot["lot_id"] not in order.accepted for lot in order.lots):
                raise ValueError("Kebun di luar tugas aktif")
            # Pertahankan ikatan ID dan isi selama jeda, termasuk timeout pertama.
            if s.setdefault("reply_hashes",{}).setdefault(ident,signature)!=signature:
                raise ValueError("ID balasan digunakan ulang")
            s.setdefault("reply_plots",{})[ident]=row["plot_code"]
            reserve(s)
            current=s["run_id"]
            s["inflight"]=ident
        # Lepas kunci SQLite selama menunggu jaringan. Periksa lagi saat menyimpan.
        start=time.perf_counter()
        metrics={"attempts":0,"api_ms":0}
        code=None
        try:
            info=(context_provider or a01.context)(row)
            raw=(inspector or a01.inspect_reply)(row,info,key,model,metrics)
            result=a01.review(raw,info)
        except urllib.error.HTTPError as e:
            code=f"HTTP_{e.code}"
        except (OSError,TimeoutError):
            code="TIMEOUT"
        except (ValueError,TypeError,KeyError,IndexError):
            code="INVALID_RESPONSE"
        with self.transaction(oid) as (s,order):
            if current!=s["run_id"] or order.stage!="WAITING_DATA":
                raise ValueError("Jawaban terlambat, periksa ulang sesi")
            s["inflight"]=None
            s["attempts"]=metrics["attempts"]
            if code:
                s["paused"]=code
                event(s,"inspect_reply",code,"Proses dijeda tanpa perubahan stok",start,"RESUME")
                return None
            action=result["action"]
            s["completed"][ident]=dict(hash=signature,action=action,attempts=metrics["attempts"],
                                       flag_old_pin=result["flag_old_pin"],requires_g1=bool(result["question"]))
            event(s,"inspect_reply","OK","Balasan ditinjau",start,action)
            if reviewed is not None:
                # Draf hanya untuk pemanggil, tanpa menyimpan teks di checkpoint atau jejak.
                reviewed.update(result)
            return action

    def apply(self,oid,operation,body,role):
        if role!="MANAGER":
            raise PermissionError("Khusus pengurus")
        if operation not in ("evidence","decision","preview"):
            raise ValueError("Alat tidak diizinkan")
        ident=operation+":"+digest(body)
        with self.transaction(oid) as (s,o):
            if ident in s["completed"]:
                return s
            if s["paused"] or s["inflight"]:
                raise RuntimeError("Sesi dijeda")
            reserve(s)
            if operation=="evidence":
                o.review_evidence(body,role)
            elif operation=="decision":
                o.decide(body,role)
                if body["decision"]=="REJECT":
                    s["rejected"].append(body.get("reason",""))
            else:
                o.preview_package(body)
            s["completed"][ident]=dict(stage=o.stage)
            sync(s,o)
            return s

    def trace(self,oid,after_seq=0):
        return [e for e in self.status(oid)["events"] if e["seq"]>after_seq]


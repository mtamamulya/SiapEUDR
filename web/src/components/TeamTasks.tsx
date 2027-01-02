"use client";

import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Heading, Loading, Unavailable, useResource } from "./workspace/Common";
import { formatKg, formatDateId } from "@/lib/format";
import { ApiError, type UserMe } from "@/lib/types";
import { decide, readPlans, readProof, replyTask, reviewProof, runOrder, teamOrders, teamRun,
  teamTasks, teamTrace, uploadProof, type Task } from "@/lib/api/team";

type Action = (label:string, fn:(key:string)=>Promise<unknown>) => void;
const status = {OPEN:"Terbuka", PENDING_REVIEW:"Perlu tinjauan", COMPLETED:"Selesai", SUPERSEDED:"Versi lama"};

function Case({task, manager, act, busy}:{task:Task; manager:boolean; act:Action; busy:boolean}) {
  const [lot,setLot]=useState(task.lot_ids[0]);
  const [downloadError,setDownloadError]=useState(false);
  return <article className="g-panel w-team-form">
    <header><h2>Petani {task.farmer_code} · {formatKg(task.potential_kg)}</h2>
      <p>{status[task.status]} · {formatDateId(task.due_on)} · {task.type==="FIELD_TASK"?"Kunjungan":"Kontak simulasi"}</p>
    </header>
    {task.latest_reply && <div>
      <b>Balasan terakhir</b><p>{task.latest_reply.text}</p>
      <p className="w-muted">Aturan lokal · {task.latest_reply.analysis.summary} {task.latest_reply.analysis.question}</p>
    </div>}
    {!manager && task.status==="OPEN" && task.type==="FIELD_TASK" && <>
      <label>Lot kasus<select className="w-input" value={lot} disabled={busy} onChange={e=>setLot(e.target.value)}>
        {task.lot_ids.map(code=><option key={code}>{code}</option>)}
      </select></label>
      <form key={"reply-"+lot} className="w-team-form" onSubmit={e=>{
        e.preventDefault();
        const text=String(new FormData(e.currentTarget).get("text")).trim();
        if (text) act(JSON.stringify(["balasan",task.id,lot,text]),k=>replyTask(task.id,lot,text,k));
      }}>
        <label>Balasan<textarea className="w-input" name="text" required maxLength={2000} /></label>
        <button className="g-btn" disabled={busy}>Simpan balasan</button>
      </form>
      <form key={"file-"+lot} className="w-team-form" onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        data.set("lot_id",lot);
        const file=data.get("file");
        if(file instanceof File) act(JSON.stringify(["bukti",task.id,lot,file.name,file.size,file.lastModified]),
          key=>uploadProof(task.id,data,key));
      }}>
        <label>Bukti asal · PDF, PNG atau JPEG hingga 5 MB
          <input type="file" required name="file" accept=".pdf,.png,.jpg,.jpeg"/>
        </label>
        <button className="g-btn g-primary" disabled={busy}>Unggah untuk ditinjau</button>
      </form>
    </>}
    {task.evidence.map(proof=><section key={proof.id} className="w-team-form">
      <p>{proof.filename} · {proof.status==="PENDING"?"Menunggu pengurus":proof.status==="ACCEPTED"?"Diterima":"Dikembalikan"}</p>
      {proof.review_reason && <p>{proof.review_reason}</p>}
      {manager && task.status!=="SUPERSEDED" && proof.status==="PENDING" && <>
        <button className="g-btn" disabled={busy} onClick={async()=>{
          try {
            const blob=await readProof(proof.id);
            const link=document.createElement("a");
            link.href=URL.createObjectURL(blob);
            link.download="bukti-"+proof.id;
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),1500);
            setDownloadError(false);
          } catch { setDownloadError(true); }
        }}>Unduh untuk diperiksa</button>
        {downloadError && <p role="alert">Berkas tidak dapat diunduh.</p>}
        <form className="w-team-form" onSubmit={e=>{
          e.preventDefault();
          const btn=(e.nativeEvent as SubmitEvent).submitter;
          if (!(btn instanceof HTMLButtonElement)) return;
          const decision=btn.value;
          const reason=String(new FormData(e.currentTarget).get("reason")).trim();
          if (reason && (decision==="ACCEPT"||decision==="REJECT")) {
            act(JSON.stringify([proof.id,decision,reason]),k=>reviewProof(proof.id,decision,reason,k));
          }
        }}>
          <label>Alasan tinjauan<input className="w-input" name="reason" required maxLength={250}/></label>
          <div className="g-actions">
            <button className="g-btn" value="REJECT" disabled={busy}>Kembalikan</button>
            <button className="g-btn g-primary" value="ACCEPT" disabled={busy}>Terima bukti</button>
          </div>
        </form>
      </>}
    </section>)}
  </article>;
}

export default function TeamTasks({user}:{user:UserMe}) {
  const params=useSearchParams();
  const manager=user.role==="MANAGER";
  const [selected,select]=useState(params.get("order") ?? "");
  const [revision,refresh]=useState(0);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const pending=useRef(new Map<string,string>());
  const load=useCallback(async()=>{
    const tasks=await teamTasks();
    // A field session may only request its own cases.
    const orders=manager ? await teamOrders() : [];
    const order=orders.find(o=>o.id===selected) ?? orders[0];
    const [run,trace]=order ? await Promise.all([teamRun(order),teamTrace(order.id)]) : [null,[]];
    let stale=false;
    let plans=null;
    if (order && run) {
      try { plans=await readPlans(order,run); }
      catch(error) {
        if (error instanceof ApiError && error.status===409) stale=true;
        else throw error;
      }
    }
    return {orders,order,run,trace,tasks,selected,revision,plans,stale};
  },[manager,selected,revision]);
  const {data,failed,retry}=useResource(load);
  if (failed) return <Unavailable message="Tugas dan izin belum dapat dicocokkan" retry={retry} />;
  if (!data || data.selected!==selected || data.revision!==revision) return <Loading label="Memeriksa tugas dan versi" />;
  const {orders,order,run,trace,tasks}=data;
  const proposal=data.stale ? null : run?.pending;
  const visible=manager ? tasks.filter(t=>t.order_id===order?.id && t.order_version===order.order_version) : tasks;

  const act:Action=async (label,fn)=>{
    if(busy) return;
    const key=pending.current.get(label) ?? crypto.randomUUID();
    pending.current.set(label,key);
    setBusy(true);
    setNotice("");
    try {
      await fn(key);
      pending.current.delete(label);
      setNotice("Tersimpan. Data dimuat ulang dari server.");
      refresh(n=>n+1);
      window.dispatchEvent(new Event("siapeudr:changed"));
    } catch (error) {
      if(error instanceof ApiError && error.status===409) {
        pending.current.clear();
        setNotice("Data berubah. Periksa kembali versi dan izin sebelum melanjutkan.");
        refresh(n=>n+1);
        window.dispatchEvent(new Event("siapeudr:changed"));
      } else setNotice(error instanceof ApiError ? error.message : "Hasil belum diketahui. Coba lagi dengan masukan yang sama.");
    } finally { setBusy(false); }
  };
  return <div className="workspace">
    <Heading title="Tugas" subtitle={user.is_demo?"Server tim · Data sintetis":"Tugas koperasi"}/>
    {notice && <p className="w-alert" role="status">{notice}</p>}
    {manager && order && <section className="g-panel w-team-form" key={order.id+"-"+revision}>
      <label>Pesanan<select className="w-input" value={order.id} disabled={busy} onChange={e=>{
        select(e.target.value);setNotice("");
      }}>{orders.map(o=><option key={o.id} value={o.id}>{o.buyer_alias} · v{o.order_version}</option>)}</select></label>
      <p>Target {formatKg(order.target_kg)} · Tenggat {formatDateId(order.due_on)}</p>
      {data.stale ? <p role="alert">Stok atau versi berubah. Periksa ulang untuk memperbarui rencana dan izin.</p>
        : run && <p>Hasil pemeriksaan terakhir · {formatKg(run.available_kg)} tersedia · Kurang {formatKg(run.shortfall_kg)}</p>}
      {!!data.plans?.plans.length && <section>
        <h2>Usulan lot</h2>
        <p className="w-muted">Belum dialokasikan. G2 dan G3 memerlukan layanan lanjutan.</p>
        <ul>{data.plans.plans.map(plan=><li key={plan.id}>
          {plan.strategies.join(" / ")} · {formatKg(plan.kg)} · {plan.farmer_count} petani · Rp{plan.cost_idr.toLocaleString("id-ID")} · {formatDateId(plan.ready_on)}
        </li>)}</ul>
      </section>}
      {["DRAFT","WAITING_DATA","READY","BLOCKED"].includes(order.status) &&
        <button className="g-btn" disabled={busy} onClick={()=>act("run-"+order.id+"-"+order.order_version,k=>runOrder(order,k))}>
          {run?"Periksa ulang stok dan bukti":"Konfirmasi dan periksa pesanan"}
        </button>}
      {proposal && <section className="w-team-form">
        <h2>G1 revisi {proposal.revision} · {proposal.mode==="CONTACT"?"Kontak simulasi":"Penugasan lapangan"}</h2>
        <p>{proposal.reason} Bukti asal · {formatKg(proposal.potential_kg)} · {formatDateId(proposal.due_at)}</p>
        <ul>{proposal.cases.map(c=><li key={c.farmer_code}>{c.farmer_code} · {formatKg(c.potential_kg)}</li>)}</ul>
        <form className="w-team-form" onSubmit={e=>{
          e.preventDefault();
          const reason=String(new FormData(e.currentTarget).get("reason")).trim();
          if (reason) act(JSON.stringify([proposal.id,"REJECT",reason]),k=>decide(proposal,"REJECT",reason,k));
        }}>
          <label>Alasan jika menolak<input className="w-input" name="reason" maxLength={250} required/></label>
          <div className="g-actions">
            <button className="g-btn" disabled={busy}>Tolak usulan</button>
            <button className="g-btn g-primary" type="button" disabled={busy}
              onClick={()=>act(proposal.id+"-APPROVE",k=>decide(proposal,"APPROVE","",k))}>
              {proposal.mode==="CONTACT"?"Setujui kontak simulasi":"Setujui penugasan"}
            </button>
          </div>
        </form>
      </section>}
      {!!trace.length && <details><summary>Jejak pemeriksaan · {trace.length} langkah</summary>
        <ol>{trace.map(e=><li key={e.seq}>{e.seq}. {e.tool} · {e.summary} · {e.result_code} · {e.duration_ms} ms</li>)}</ol>
      </details>}
    </section>}
    {!visible.length && <p className="g-panel g-empty">Belum ada tugas untuk ditampilkan.</p>}
    {visible.map(t=><Case key={t.id+"-"+revision} task={t} manager={manager} act={act} busy={busy}/>)}
  </div>;
}

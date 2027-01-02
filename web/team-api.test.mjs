// Contract fixtures only. No server, real login, upload, MongoDB or messages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

process.env.NEXT_PUBLIC_TEAM_API="true";
process.env.NEXT_PUBLIC_TEAM_DEMO="true";
process.env.NEXT_PUBLIC_DEMO_MODE="false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB="false";
registerHooks({
  resolve(s,c,next) {
    if (s.startsWith("@/lib/")) return {shortCircuit:true,url:new URL("./src/"+s.slice(2)+".ts",import.meta.url).href};
    if (s==="./team") return {shortCircuit:true,url:new URL("./team.ts",c.parentURL).href};
    return next(s,c);
  }
});
const team=await import("./src/lib/api/team.ts");
const api=await import("./src/lib/api/index.ts");
const oid="1".repeat(24), plot="2".repeat(24), lot="3".repeat(24), gid="4".repeat(24), tid="5".repeat(24);
const order={id:oid,version:2,status:"WAITING_DATA",target_kg:10000,buyer_alias:"DE-01"};
const approval={id:gid,gate:"G1",order_id:oid,order_version:2,revision:2,mode:"FIELD",subject_id:"draft",
  reason:"Simulasi",due_at:"2027-01-02",cases:[{lot_ids:[lot]}],potential_kg:100};
const session={id:"sim",role:"MANAGER",username:"penguji",coop_code:"UJI",is_demo:true};
const data={lot_count:1,total_kg:100,by_bucket_kg:{ready:0,missing:100,allocated:0,held:0},
  items:[{id:lot,plot_id:plot,kg:100,bucket:"missing",plot_code:"P085",lot_code:"L085",
    farmer_code:"F085",ready_on:"2026-12-30",geo_status:"CLEAR",evidence_state:"MISSING"}]};
const layer={signal_ha:0,coverage_pct:100};
const check={id:plot,plot_code:"P085",geom:{type:"Polygon",coordinates:[]},check:{plot_code:"P085",status:"CLEAR",
  synthetic:true,plot_area_ha:1.2,deed_area_ha:1.2,reasons:[],forest_2020:layer,loss:layer,overlap:layer}};
const run={order_id:oid,order_version:2,snapshot_id:"synthetic",stage:"WAIT_G1",pending:approval};
const credentials=()=>new FormData();

async function setup(t, routes={}, profile=session) {
  globalThis.window=Object.assign(new EventTarget(),{isSecureContext:true});
  const calls=[];
  const token=crypto.randomUUID();
  t.mock.method(globalThis,"fetch",async (path, init)=>{
    const route=(init.method ?? "GET")+" "+path;
    assert.equal(init.redirect,"error");
    assert.equal(init.credentials,"omit");
    if (route==="POST /v1/session") return Response.json({access_token:token});
    assert.equal(init.headers.Authorization,"Bearer "+token);
    if (route==="DELETE /v1/session") return new Response(null,{status:204});
    if (route==="GET /v1/me") return Response.json(profile);
    assert.ok(Object.hasOwn(routes,route),"Rute tak diharapkan "+route);
    calls.push({route,init});
    return routes[route] instanceof Response ? routes[route] : Response.json(routes[route]);
  });
  t.after(async()=>{await team.logoutTeam().catch(()=>{});delete globalThis.window;});
  return calls;
}

test("Tiruan B02: sesi, paginasi, kelompok stok, kode ke ID kebun dan versi",async t=>{
  await setup(t,{"GET /v1/orders?limit=100&offset=0":[order],"GET /v1/lots?limit=1000&offset=0":data,
    ["GET /v1/plots/"+plot+"/checks"]:check,["GET /v1/orders/"+oid+"/runs"]:run,
    ["GET /v1/orders/"+oid+"/plans"]:{snapshot_id:run.snapshot_id,order_version:2,plans:[]}});
  assert.equal((await team.loginTeam(credentials())).cooperative_name,"UJI");
  assert.equal((await api.getOrders())[0].order_version,2);
  assert.equal((await api.getInventory()).summary.missing,100);
  assert.equal((await api.getLots())[0].weight_kg,100);
  assert.equal((await api.getPlotCheck("P085")).polygon_ha,1.2);
  const [pending]=await api.getActiveApprovals();
  assert.equal(pending.id,gid);
  assert.equal(pending.revision,2);
  await team.logoutTeam();
  await assert.rejects(api.getOrders(),e=>e.status===401);
});
test("Tiruan B02: tidak membuka ruang demo dengan profil data nyata",async t=>{
  await setup(t,{}, {...session,is_demo:false});
  await assert.rejects(team.loginTeam(credentials()),e=>e.status===403);
  await assert.rejects(team.teamTasks(),e=>e.status===401);
});
test("Tiruan B03: FIELD membaca tugas sendiri, tanpa stok atau permintaan pengurus",async t=>{
  const calls=await setup(t,{"GET /v1/tasks":[{id:tid}],["POST /v1/tasks/"+tid+"/replies"]:{},
    ["POST /v1/tasks/"+tid+"/evidence"]:{status:"PENDING"}},{...session,role:"FIELD"});
  assert.equal((await team.loginTeam(credentials())).role,"FIELD");
  assert.equal((await team.teamTasks())[0].id,tid);
  await team.replyTask(tid,lot,"Balasan sintetis","reply-1");
  const file=new FormData();file.set("lot_id",lot);file.set("file",new Blob(["%PDF-"]), "sintetis.pdf");
  await team.uploadProof(tid,file,"proof-1");
  assert.equal(calls.length,3);
  assert.equal(calls[1].init.headers["Idempotency-Key"],"reply-1");
  assert.equal(JSON.parse(calls[1].init.body).lot_id,lot);
  assert.equal(calls[2].init.headers["Content-Type"],undefined);
  assert.equal(calls[2].init.body,file);
});
test("Tiruan B03: konflik versi, alasan wajib, G2 dan G3 tidak bisa diputuskan di jalur G1",async t=>{
  const calls=await setup(t,{["GET /v1/orders/"+oid+"/runs"]:{...run,order_version:1},
    ["POST /v1/approvals/"+gid+"/decision"]:Response.json({detail:{code:"STALE_PLAN",message:"Usang"}},{status:409})});
  await team.loginTeam(credentials());
  await assert.rejects(team.teamRun(team.mapOrder(order)),e=>e.status===409);
  assert.throws(()=>team.decide(approval,"REJECT","","test"));
  for(const gate of ["G2","G3"]) assert.throws(()=>team.decide({...approval,gate},"APPROVE","","test"));
  await assert.rejects(team.decide(approval,"REJECT","Periksa","decision-1"),e=>e.status===409 && e.code==="STALE_PLAN");
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(calls[1].init.body),{order_id:oid,order_version:2,gate:"G1",subject_id:"draft",
    revision:2,decision:"REJECT",reason:"Periksa"});
});
test("Tiruan B02: pengunggahan dan konfirmasi batch memakai dua permintaan",async t=>{
  const preview={id:tid,lot_count:1,received_kg:100,plot_count:1};
  const calls=await setup(t,{"POST /v1/imports":preview,
    ["POST /v1/imports/"+tid+"/commit"]:{added_lots:1,added_kg:100}});
  await team.loginTeam(credentials());
  const data=new FormData();
  const batch=await team.previewBatch(data,"preview");
  assert.equal(calls.length,1);
  assert.equal((await team.confirmBatch(batch,"commit")).added_lots,1);
  assert.equal(calls[1].init.headers["Idempotency-Key"],"commit");
});
test("Tiruan B03: pemeriksaan eksplisit, jejak dan tinjauan bukti",async t=>{
  const calls=await setup(t,{["POST /v1/orders/"+oid+"/runs"]:run,
    ["GET /v1/orders/"+oid+"/events?after_seq=0&limit=200"]:[{seq:1,tool:"G1",result_code:"WAIT_G1",
      duration_ms:10,summary:"Simulasi",next_action:"MANAGER"}],
    ["POST /v1/evidence/"+tid+"/review"]:{status:"ACCEPTED"}});
  await team.loginTeam(credentials());
  assert.equal((await team.runOrder(team.mapOrder(order),"run")).stage,"WAIT_G1");
  assert.deepEqual(JSON.parse(calls[0].init.body),{order_version:2});
  assert.equal((await team.teamTrace(oid))[0].seq,1);
  await team.reviewProof(tid,"ACCEPT","Diperiksa","review");
  assert.equal(JSON.parse(calls[2].init.body).reason,"Diperiksa");
});
test("Tiruan B03: versi dan snapshot usulan lot harus sesuai",async t=>{
  const plans={order_version:2,snapshot_id:"synthetic",plans:[]};
  await setup(t,{["GET /v1/orders/"+oid+"/plans"]:plans});
  await team.loginTeam(credentials());
  assert.deepEqual(await team.readPlans(team.mapOrder(order),run),plans);
  await assert.rejects(team.readPlans(team.mapOrder(order),{...run,snapshot_id:"baru"}),e=>e.status===409);
  await assert.rejects(team.readPlans(team.mapOrder({...order,version:3}),run),e=>e.status===409);
});
test("Tiruan B03: G1 kedaluwarsa hilang dari ringkasan dan notifikasi",async t=>{
  await setup(t,{"GET /v1/orders?limit=100&offset=0":[order],["GET /v1/orders/"+oid+"/runs"]:run,
    ["GET /v1/orders/"+oid+"/plans"]:Response.json({detail:{code:"STALE_PLAN",message:"Stok berubah"}},{status:409})});
  await team.loginTeam(credentials());
  assert.deepEqual(await api.getActiveApprovals(),[]);
});

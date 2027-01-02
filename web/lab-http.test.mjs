// Black-box localhost khusus server pratinjau. Tidak ada pengiriman keputusan.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { parseTrace } from "./src/lib/trace.ts";

const base = "http://127.0.0.1:8033";
process.env.NEXT_PUBLIC_API_URL=base;
process.env.NEXT_PUBLIC_DEMO_MODE="false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB="true";
process.env.NEXT_PUBLIC_TEAM_API="false";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./gayo-sample") {
      return {shortCircuit:true,url:new URL("./gayo-sample.ts", context.parentURL).href};
    }
    if (specifier === "@/lib/types" || specifier === "@/lib/api/http-client") {
      return {shortCircuit:true,url:new URL("./src/" + specifier.slice(2) + ".ts", import.meta.url).href};
    }
    return next(specifier,context);
  }
});

const original = globalThis.fetch;
globalThis.fetch = (path, init) => {
  assert.equal(new URL(path).origin,base);
  assert.equal(init.method ?? "GET","GET");
  return original(path,{...init,headers:{...init.headers,Origin:"http://127.0.0.1:3033"},redirect:"error"});
};
const api=await import("./src/lib/api/index.ts");
const {httpClient}=await import("./src/lib/api/http-client.ts");
const {DEMO_LOTS, getDemoPlotCheck}=await import("./src/lib/api/demo-fixture.ts");

test("Tugas membaca ulang G1 revisi 2 dan jejak LangGraph dari FastAPI", async () => {
  assert.equal(api.IS_DEMO_MODE,false);
  const me=await api.getMe();
  assert.equal(me.role,"MANAGER");
  assert.equal(me.is_demo,true);
  const [order]=await api.getOrders();
  const [approval]=await api.getActiveApprovals();
  assert.equal(approval.order_id,order.id);
  assert.equal(approval.gate,"G1");
  assert.equal(approval.revision,2);
  const events=parseTrace(await httpClient.readLabTrace(order.id));
  assert.deepEqual(events.map(e=>e.tool),["get_inventory","check_documents","check_forest_overlap","draft_recovery","G1","draft_recovery"]);
  assert.equal(events[4].result_code,"REJECT");
  assert.equal(events[5].result_code,"WAIT_G1");
  await assert.rejects(api.createOrder(order,"uji"),e=>e.status===403);
});

test("B01 → FastAPI → klien stok dan kebun Fira",async () => {
  const inventory=await api.getLots();
  assert.equal(inventory.length,100);
  assert.deepEqual(await api.getStockSummary(),{total:14000,ready:8500,held:1700,missing:1800,allocated:2000});
  for(const code of ["P001","P091","P092","P093","P094","P095"]){
    const result=await api.getPlotCheck(code);
    assert.equal(result.synthetic,true);
    assert.equal(result.status, inventory.find(x=>x.plot_code===code).geo_status);
    assert.ok(result.polygon_ha>0);
    if(code==="P094") assert.equal(result.overlap_ha,null);
    if(code==="P095") assert.ok(result.deed_ha>result.polygon_ha);
  }
});

test("Jejak tak berurutan ditolak dan atribut internal diabaikan",()=>{
  const event={seq:1,duration_ms:1,tool:"G1",summary:"Simulasi",next_action:"MANAGER",result_code:"WAIT_G1"};
  assert.throws(()=>parseTrace([event,event]));
  assert.throws(()=>parseTrace([{...event,duration_ms:-1}]));
  assert.deepEqual(parseTrace([{...event,payload:"internal"}]),[event]);
});

test("Seluruh lot dan ukuran kebun Gayo konsisten dengan B01 di lab", async () => {
  const {items, summary} = await api.getInventory();
  assert.equal(items.length, DEMO_LOTS.length);
  assert.deepEqual(summary, await api.getStockSummary());
  const byCode = new Map(items.map(x => [x.lot_code, x]));
  for (const sample of DEMO_LOTS) {
    const lot = byCode.get(sample.lot_code);
    for (const key of ["plot_code","farmer_code","weight_kg","group","geo_status","evidence_status","ready_on"]) {
      assert.equal(lot[key], sample[key], sample.lot_code + " " + key);
    }
    const plot = await api.getPlotCheck(sample.plot_code);
    const display = getDemoPlotCheck(sample.plot_code);
    for (const key of ["status","synthetic","coverage_pct","deed_ha"]) {
      assert.equal(plot[key], display[key], sample.plot_code + " " + key);
    }
    for (const key of ["polygon_ha","cover_2020_ha","loss_after_2020_ha","overlap_ha"]) {
      if (plot[key] === null || display[key] === null) assert.equal(plot[key], display[key]);
      else assert.ok(Math.abs(plot[key] - display[key]) <= 0.00005, sample.plot_code + " " + key);
    }
  }
});

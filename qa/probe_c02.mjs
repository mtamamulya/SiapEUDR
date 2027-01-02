// Node 24, tanpa npm. Hanya GET ke port sementara milik tes Python.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const [port, expectedGate, expectedReady, expectedStatus] = process.argv.slice(2);
assert.match(port, /^[1-9][0-9]{0,4}$/);
const base = "http://127.0.0.1:" + port;
process.env.NEXT_PUBLIC_API_URL = base;
process.env.NEXT_PUBLIC_DEMO_MODE = "false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB = "false";
process.env.NEXT_PUBLIC_TEAM_API = "false";
const lib = new URL("../web/src/lib/", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (["@/lib/types", "@/lib/api/http-client"].includes(specifier)) {
      return { shortCircuit: true, url: new URL(specifier.slice(6) + ".ts", lib).href };
    }
    return next(specifier, context);
  }
});
const localFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  assert.equal(new URL(url).origin, base);
  assert.equal(init?.method ?? "GET", "GET");
  const response = await localFetch(url, {...init, redirect:"error"});
  assert.equal(response.headers.get("x-siapeudr-data"), "synthetic");
  return response;
};

const api = await import(new URL("api/index.ts", lib));
assert.equal(api.IS_DEMO_MODE, false);
const user = await api.getMe();
assert.equal(user.is_demo, true);
assert.equal(user.role, "MANAGER");
const [order] = await api.getOrders();
assert.equal(order.buyer_alias, "DE-01");
assert.equal(order.status, expectedStatus);
const active = await api.getActiveApprovals();
assert.deepEqual(active.map(a => a.gate), expectedGate === "-" ? [] : [expectedGate]);
for (const a of active) {
  assert.equal(a.order_id, order.id);
  assert.ok(a.active && a.subject_id && a.revision > 0);
}
const summary = await api.getStockSummary();
const lots = await api.getLots();
assert.equal(lots.length, 100);
assert.equal(new Set(lots.map(l => l.lot_code)).size, 100);
assert.equal(summary.total, 14000);
assert.equal(summary.ready, Number(expectedReady));
for (const group of ["ready","missing","held","allocated"]) {
  assert.equal(summary[group], lots.filter(l => l.group === group)
    .reduce((sum,l) => sum + l.weight_kg, 0));
}
const trace = await (await fetch(base + "/v1/orders/" + order.id + "/events?after_seq=0")).json();
assert.deepEqual(trace.map(e => e.seq), trace.map((_,i) => i + 1));
assert.ok(trace.some(e => e.tool === "get_inventory"));
assert.ok(!JSON.stringify(trace).includes("source_hash"));
await assert.rejects(api.getPlotCheck("outside-demo"), e => e.status === 404 && e.code === "NO_FIXTURE");
await assert.rejects(api.createOrder({...order,budget_idr:null}, "sim-only"), e => e.status === 0);
console.log(JSON.stringify({source:"SYNTHETIC_LOOPBACK", gate:expectedGate, status:order.status,
  revision:active[0]?.revision, lots:lots.length, ready:summary.ready, events:trace.length}));

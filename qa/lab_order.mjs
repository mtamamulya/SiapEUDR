// Pesanan sintetis PRD melalui fungsi createOrder milik C02 ke API lokal sementara.
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
const port=process.argv[2];
assert.match(port,/^[1-9][0-9]{0,4}$/);
const base="http://127.0.0.1:"+port;
process.env.NEXT_PUBLIC_API_URL=base;
process.env.NEXT_PUBLIC_DEMO_MODE="false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB="false";
process.env.NEXT_PUBLIC_TEAM_API="false";
const lib=new URL("../web/src/lib/",import.meta.url);
registerHooks({resolve(specifier,context,next){
  if (["@/lib/types","@/lib/api/http-client"].includes(specifier))
    return {shortCircuit:true,url:new URL(specifier.slice(6)+".ts",lib).href};
  return next(specifier,context);
}});
const call=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
  assert.equal(url,base+"/v1/orders");
  const response=await call(url,{...options, redirect:"error"});
  assert.equal(response.headers.get("x-siapeudr-data"),"synthetic");
  return response;
};
const api=await import(new URL("api/index.ts",lib));
const {create_order:draft}=JSON.parse(readFileSync(new URL("../contoh-integrasi.json",import.meta.url),"utf8"));
const order=await api.createOrder(draft,"de-01-sintetis");
assert.deepEqual(order,await api.createOrder(draft,"de-01-sintetis"));
assert.equal((await api.getOrders()).length,1);
assert.equal(order.status,"DRAFT");
console.log(JSON.stringify(order));

// Komponen React dalam proses Node dengan sesi sintetis, tanpa browser atau jaringan.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const src = new URL("src/", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/") || (specifier.startsWith(".") && context.parentURL?.startsWith(src.href))) {
      const ref = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
      for (const suffix of [".ts", ".tsx", "/index.ts"]) {
        const url = ref.href + suffix;
        if (existsSync(new URL(url))) return {url, shortCircuit: true};
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith(src.href) && /\.tsx?$/.test(url)) {
      const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        fileName: new URL(url).pathname, compilerOptions: {
          jsx:ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext
        }
      }).outputText;
      return {format:"module",source,shortCircuit:true};
    }
    return next(url,context);
  }
});
const {default: TaskDemo} = await import("./src/components/TaskDemo.tsx");
const {readDemo, saveDemo} = await import("./src/lib/api/demo-session.ts");
const {MANAGER_ID, FIELD_ID, demoStep} = await import("./src/lib/api/task-demo.ts");
const render = () => renderToStaticMarkup(createElement(TaskDemo));

test("Identitas wajib cocok dengan mode, FIELD hanya membuka /tugas", async () => {
  const {canOpen, validateSession} = await import("./src/lib/access.ts");
  const profile = {id:"sim", name:"Penguji", role:"FIELD", cooperative_name:"Simulasi", is_demo:true};
  assert.throws(() => validateSession(profile, false));
  assert.throws(() => validateSession({...profile, is_demo:false}, true));
  assert.throws(() => validateSession({...profile, role:"UNKNOWN"}, true));
  assert.equal(validateSession(profile, true), profile);
  assert.equal(canOpen(profile.role, "/tugas"), true);
  for (const path of ["/","/ringkasan","/stok","/pesanan","/pesanan/baru","/kebun/P095","/tugas/lain"]) {
    assert.equal(canOpen("MANAGER",path),true);
    assert.equal(canOpen("FIELD",path),false);
  }
});

test("Konfigurasi kosong, dua mode sekaligus, URL lab keliru dan label hilang ditolak", async () => {
  const original = globalThis.fetch;
  const env = {...process.env};
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("{}"); };
  async function client(url, demo, lab) {
    process.env.NEXT_PUBLIC_API_URL=url;
    process.env.NEXT_PUBLIC_DEMO_MODE=String(demo);
    process.env.NEXT_PUBLIC_SYNTHETIC_LAB=String(lab);
    return (await import("./src/lib/api/http-client.ts?mode="+[demo,lab,url].join("-"))).httpClient;
  }
  const local="http://127.0.0.1:8033";
  try {
    for (const args of [["",false,false],[local,true,true],["https://example.invalid",false,true],[local,false,false]]) {
      const c=await client(...args);
      await assert.rejects(c.getMe());
    }
    assert.equal(calls,0);
    const c=await client(local,false,true);
    await assert.rejects(c.getMe(), /Identitas layanan sintetis/);
    assert.equal(calls,1);
    globalThis.window = {};
    globalThis.fetch = async () => new Response("{}", { headers: {"X-SiapEUDR-Data":"synthetic"} });
    const real = await client("https://example.invalid",false,false);
    await assert.rejects(real.getInventory(), /sintetis ditolak/);
  } finally {
    delete globalThis.window;
    globalThis.fetch = original;
    process.env = env;
  }
});

test("Tidak membuka sesi simulasi di server atau mode API", () => {
  assert.throws(readDemo, /mode demo/);
  globalThis.window = {};
  process.env.NEXT_PUBLIC_DEMO_MODE = "false";
  try { assert.throws(readDemo, /mode demo/); } finally { delete globalThis.window; }
});

test("Markup C03 untuk G1 dua tahap, tunggu bukti, terima, dan konflik", () => {
  globalThis.window = {};
  process.env.NEXT_PUBLIC_DEMO_MODE = "true";
  const manager = {role:"MANAGER",id:MANAGER_ID};
  const field = {role:"FIELD",id:FIELD_ID};
  try {
    const start = saveDemo();
    const view = render();
    assert.match(view,/Data sintetis/);
    assert.match(view,/Kurang 1\.500 kg/);
    assert.match(view,/8\.500 kg/);
    assert.match(view,/Belum ada tugas lapangan/);
    assert.doesNotMatch(view,/Pratinjau sebagai petugas/);
    const draft = saveDemo(demoStep(start, manager, {
      type:"REJECT",approval:start.approval,orderVersion:1,reason:"Kunjungan simulasi"
    }));
    assert.match(render(),/G1 menunggu · Revisi 2/);
    assert.match(render(),/Belum ada tugas lapangan/);
    const assigned = saveDemo(demoStep(draft, manager, {
      type:"APPROVE",approval:draft.approval,orderVersion:1
    }));
    assert.match(render(),/Tugas 01 · Enam kasus/);
    const waiting = saveDemo(demoStep(assigned, field, {
      type:"REPLY",code:"L088",text:"Contoh sintetis",hasProof:true
    }));
    assert.match(render(),/Terima bukti simulasi/);
    assert.match(render(),/8\.500 kg/);
    saveDemo(demoStep(waiting,manager,{type:"ACCEPT",code:"L088"}));
    assert.match(render(),/8\.900 kg/);
    assert.doesNotMatch(render(),/Terima bukti simulasi/);
    saveDemo(demoStep(start,manager,{type:"CONFLICT"}));
    assert.match(render(),/Tidak ada izin aktif/);
    assert.doesNotMatch(render(),/G1 menunggu/);
  } finally { delete globalThis.window; }
});

test("Gayo mengikuti revisi tugas, tinjauan dan tenggat tanpa menghubungi server", async () => {
  const env = {...process.env};
  const original = globalThis.fetch;
  globalThis.window = new EventTarget();
  globalThis.fetch = async () => { throw Error("Jaringan tidak diizinkan"); };
  process.env.NEXT_PUBLIC_DEMO_MODE="true";
  process.env.NEXT_PUBLIC_SYNTHETIC_LAB="false";
  const manager={role:"MANAGER",id:MANAGER_ID};
  const field={role:"FIELD",id:FIELD_ID};
  try {
    const api=await import("./src/lib/api/index.ts");
    const {readiness}=await import("./src/components/overview/shared.ts");
    const start=saveDemo();
    let updates=0;
    window.addEventListener("siapeudr:demo", () => { updates++; });
    assert.equal((await api.getActiveApprovals())[0].revision,1);
    const draft=saveDemo(demoStep(start, manager, {
      type:"REJECT", approval:start.approval, orderVersion:1, reason:"Simulasi kunjungan"
    }));
    assert.equal((await api.getActiveApprovals())[0].revision,2);
    const assigned=saveDemo(demoStep(draft, manager, {
      type:"APPROVE", approval:draft.approval, orderVersion:1
    }));
    assert.deepEqual(await api.getActiveApprovals(),[]);
    const review=saveDemo(demoStep(assigned,field,{type:"REPLY",code:"L088",text:"Bukti uji",hasProof:true}));
    assert.equal((await api.getInventory()).summary.ready,8500);
    saveDemo(demoStep(review,manager,{type:"ACCEPT",code:"L088"}));
    const {items,summary}=await api.getInventory();
    const [order]=await api.getOrders();
    assert.equal(updates,4);
    assert.equal(summary.ready,8900);
    assert.equal(readiness(order,items).shortage,1100);
    assert.deepEqual(await api.getStockSummary(),summary);
    assert.deepEqual(await api.getLots(),items);
    saveDemo(demoStep(start,manager,{type:"CONFLICT"}));
    assert.equal((await api.getOrders())[0].order_version,2);
    assert.deepEqual(await api.getActiveApprovals(),[]);
  } finally {
    saveDemo();
    delete globalThis.window;
    globalThis.fetch=original;
    process.env=env;
  }
});

test("Pemberitahuan: dilihat, dibaca, dan revisi baru dicatat per akun", async () => {
  const {bacaCatatan, kunci, simpanCatatan, tandai} = await import("./src/lib/pemberitahuan.ts");
  const isi = new Map();
  globalThis.localStorage = {getItem:k=>isi.get(k) ?? null, setItem:(k,v)=>isi.set(k,v)};
  try {
    const g1 = {id:"sim-a", gate:"G1", revision:1}, revisi = {...g1, id:"sim-b", revision:2};
    const dilihat = tandai(bacaCatatan("a"), "dilihat", [g1]);
    assert.deepEqual(dilihat, {dilihat:[kunci(g1)], dibaca:[]});
    simpanCatatan("a", tandai(dilihat, "dibaca", [g1]));
    assert.deepEqual(bacaCatatan("a"), {dilihat:[kunci(g1)], dibaca:[kunci(g1)]});
    assert.equal(bacaCatatan("a").dilihat.includes(kunci(revisi)), false);
    assert.deepEqual(bacaCatatan("b").dibaca, []);
    isi.set("siapeudr:pemberitahuan:a", "rusak");
    assert.deepEqual(bacaCatatan("a").dibaca, []);
  } finally { delete globalThis.localStorage; }
});

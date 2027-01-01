import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approvalSummary } from "./src/lib/approval-summary.ts";
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "./gayo-sample")
      return {shortCircuit: true, url: new URL("./gayo-sample.ts", context.parentURL).href};
    return next(specifier, context);
  }
});
const { DEMO_APPROVALS, DEMO_LOTS, DEMO_STOCK_SUMMARY, getDemoPlotCheck, listDemoOrders } =
  await import("./src/lib/api/demo-fixture.ts");
import {
  demoStep, FIELD_ID, initialDemo, MANAGER_ID, replyExample, caseList,
} from "./src/lib/api/task-demo.ts";

const manager = { role: "MANAGER", id: MANAGER_ID };
const field = { role: "FIELD", id: FIELD_ID };
const start = () => initialDemo(listDemoOrders()[0], DEMO_APPROVALS[0], DEMO_LOTS, DEMO_STOCK_SUMMARY);
function decide(s, type, reason = "Visitasi") {
  return { type, approval: s.approval, orderVersion: s.order.order_version, reason };
}
const reject = (s) => demoStep(s, manager, decide(s, "REJECT"));
const approve = (s) => demoStep(s, manager, decide(s, "APPROVE"));
const reply = (code, text = "Dokumen sintetis.") => ({ type: "REPLY", code, text, hasProof: true });
const accept = (code) => ({ type: "ACCEPT", code });

test("Ringkasan mengikat G1 ke pesanan yang tepat meski ada draf baru", () => {
  const s = start();
  const newest = {...s.order, id:"newest", target_kg:1000};
  const linked = approvalSummary([newest, s.order], [s.approval]);
  assert.equal(linked.activeOrder.id, s.order.id);
  assert.equal(linked.activeG1.order_id, s.order.id);
  assert.equal(approvalSummary([newest], [s.approval]).unresolved, true);
  assert.equal(approvalSummary([s.order], [s.approval,s.approval]).activeG1, null);
  assert.equal(approvalSummary([s.order], [{...s.approval, gate:"G2"}]).activeG1, null);
});

test("100 baris sesuai CSV sintetis dan empat kelompok stok konsisten", () => {
  const rows = readFileSync(new URL("../data/stok-demo.csv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length, DEMO_LOTS.length);
  const totals = { ready: 0, missing: 0, held: 0, allocated: 0, total: 0 };
  rows.forEach((line, i) => {
    const [farmer, plot, code,,,kg,,day,,,,proof,,reserved] = line.split(",");
    const lot = DEMO_LOTS[i];
    assert.deepEqual([lot.farmer_code, lot.plot_code, lot.lot_code, lot.weight_kg, lot.evidence_status], [farmer, plot, code, +kg, proof]);
    assert.equal(lot.group === "allocated", Boolean(reserved));
    assert.equal(lot.ready_on, new Date(Date.UTC(2026, 11, 28 + Number(day))).toISOString().slice(0,10));
    totals[lot.group] += lot.weight_kg;
    totals.total += lot.weight_kg;
  });
  assert.deepEqual(totals, DEMO_STOCK_SUMMARY);
  assert.deepEqual(caseList(DEMO_LOTS).map((x) => x.lot_code), ["L088","L089","L090","L087","L086","L085"]);
});

test("Status contoh konsisten dengan kontrol sintetis, luas hasil GIS tidak direka", () => {
  const rows = readFileSync(new URL("../qa/kunci-spasial.csv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1);
  for (const line of rows) {
    const [plot, pixels, valid,,,, status] = line.split(",");
    const p = getDemoPlotCheck(plot);
    assert.equal(p.status, status);
    assert.equal(p.coverage_pct, 100 * Number(valid) / Number(pixels));
    assert.equal(p.synthetic, true);
    assert.ok(p.polygon_ha > 0);
  }
  assert.throws(() => getDemoPlotCheck("P000"), /tidak ditemukan/);
});

test("Kontak simulasi saja, penolakan memerlukan alasan, G1 pengganti unik dan tidak dapat dipakai ulang", () => {
  const s = start();
  assert.equal(approve(s).mode, "CONTACT_DONE");
  assert.equal(demoStep(s, manager, decide(s, "REJECT", "   ")), s);
  const draft = reject(s);
  assert.equal(draft.mode, "FIELD");
  assert.notEqual(draft.approval.subject_id, s.approval.subject_id);
  assert.equal(draft.approval.revision, 2);
  assert.equal(demoStep(draft, manager, decide(s, "APPROVE")), draft);
  assert.equal(demoStep(draft, field, reply("L085")), draft);
  assert.equal(reject(draft).mode, "BLOCKED");
  const task = approve(draft);
  assert.equal(task.mode, "ASSIGNED");
  assert.equal(task.approval, null);
  assert.equal(demoStep(task, manager, decide(draft, "APPROVE")), task);
});

test("Ruang izin terbatas pada G1 aktif, pengurus, versi pesanan, revisi, dan subjek yang tepat", () => {
  const s = start();
  const a = decide(s, "APPROVE");
  for (const change of [{gate: "G2"}, {gate: "G3"}, {active: false}, {subject_id: "lain"}, {revision: 4}, {order_id: "lain"}]) {
    assert.equal(demoStep(s, manager, {...a, approval: {...s.approval, ...change}}), s);
  }
  assert.equal(demoStep(s, field, a), s);
  assert.equal(demoStep(s, manager, {...a, orderVersion: 99}), s);
  const conflict = demoStep(s, manager, {type:"CONFLICT"});
  assert.equal(conflict.order.order_version, 2);
  assert.equal(conflict.approval, null);
  assert.equal(demoStep(conflict, manager, a), conflict);
});

test("R06 plus lampiran tetap tertahan sampai konfirmasi lokasi, bukti baru, dan tinjauan", () => {
  const task = approve(reject(start()));
  const check = demoStep(task, field, reply("L085", replyExample));
  assert.equal(check.replies.L085.needsLocation, true);
  assert.equal(demoStep(check, manager, accept("L085")), check);
  const incomplete = demoStep(check, field, reply("L085", "Oke"));
  assert.equal(incomplete.replies.L085.needsLocation, true);
  assert.equal(demoStep(incomplete, manager, accept("L085")), incomplete);
  const clarified = demoStep(incomplete, field, {...reply("L085", "Lokasi P085 dikonfirmasi."), locationConfirmed: true});
  assert.equal(clarified.stock.ready, 8500);
  assert.equal(clarified.replies.L085.needsLocation, false);
  const updated = demoStep(clarified, manager, accept("L085"));
  assert.equal(updated.stock.ready, 8600);
});

test("Petugas lain, kasus asing, bukti kosong dan pengembalian tidak menambah stok", () => {
  const task = approve(reject(start()));
  assert.equal(demoStep(task, {...field, id: "lain"}, reply("L085")), task);
  assert.equal(demoStep(task, manager, reply("L085")), task);
  assert.equal(demoStep(task, field, reply("L091")), task);
  assert.equal(demoStep(task, field, reply("L085"," ")), task);
  const absent = demoStep(task, field, {...reply("L085"), hasProof: false});
  assert.equal(demoStep(absent, manager, accept("L085")), absent);
  const pending = demoStep(task, field, reply("L085"));
  assert.equal(demoStep(pending, field, accept("L085")), pending);
  const returned = demoStep(pending, manager, {type:"RETURN", code:"L085"});
  assert.equal(demoStep(returned, manager, accept("L085")), returned);
  assert.equal(returned.stock.ready, 8500);
});

test("Enam kasus, urutan bebas, tanpa duplikasi, stok siap hanya setelah tinjauan", () => {
  let s = approve(reject(start()));
  for (const code of ["L087","L085","L088","L086","L090","L089"]) {
    const before = s.stock.ready;
    s = demoStep(s, field, reply(code));
    assert.equal(s.stock.ready, before);
    s = demoStep(s, manager, accept(code));
    assert.equal(demoStep(s, manager, accept(code)), s);
    if (code === "L086") assert.equal(s.stock.ready, 9500);
  }
  assert.equal(s.stock.ready, 10300);
  assert.equal(s.stock.missing, 0);
  assert.equal(s.stock.allocated, 2000);
  assert.equal(s.approval, null);
  assert.equal(start().stock.ready, 8500);
});

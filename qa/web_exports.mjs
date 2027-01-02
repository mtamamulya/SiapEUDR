// Uji luring. Hanya klik unduhan dan respons lampiran yang ditiru.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { resolveObjectURL } from "node:buffer";
import { join } from "node:path";

const src = new URL("../web/src/", import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/") || (specifier.startsWith(".") && context.parentURL?.startsWith(src.href))) {
      const ref = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
      for (const suffix of [".ts", "/index.ts"]) {
        const url = ref.href + suffix;
        if (existsSync(new URL(url))) return { url, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
});
Object.assign(process.env, {
  NEXT_PUBLIC_TEAM_API: "false", NEXT_PUBLIC_SYNTHETIC_LAB: "false", NEXT_PUBLIC_DEMO_MODE: "true",
});
const { downloadReport, downloadProof } = await import("@/lib/download");
const { DEMO_LOTS: lots, DEMO_STOCK_SUMMARY: summary, DEMO_APPROVALS, listDemoOrders } =
  await import("@/lib/api/demo-fixture");
const { readiness } = await import("@/components/overview/shared");
const { stockReport, overviewReport, reviewReport, orderReport, draftReport } =
  await import("@/components/overview/reports");
const { workbook } = await import("@/lib/xlsx");

const output = process.argv[2];
const files = new Map();
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, "a");
    return { click() { files.set(this.download, resolveObjectURL(this.href)); } };
  },
};
globalThis.window = { setTimeout(fn) { fn(); } };

const [order] = listDemoOrders();
const [approval] = DEMO_APPROVALS;
const progress = readiness(order, lots);
const candidates = progress.candidates;
const selected = candidates.filter(l => l.lot_code !== "L088");
const allocated = lots.filter(l => l.group === "allocated");
const notes = { [candidates[0].id]: '=1+1, "Gayo" & <kopi>\nBaris kedua' };
downloadReport("stok-allocated", stockReport(allocated));
downloadReport("stok-all", stockReport(lots));
downloadReport("ringkasan", ...overviewReport(summary, order, progress));
downloadReport("pesanan", orderReport([order], lots));
downloadReport("daftar-tinjauan", reviewReport(selected, order, approval));
downloadReport("draf-tugas", draftReport(candidates, order, approval, notes));
assert.equal(files.size, 6);
for (const [name, file] of files) {
  assert.match(name, /^SiapEUDR-[a-z-]+-sintetis\.xlsx$/);
  assert.equal(file.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  await writeFile(join(output, name), new Uint8Array(await file.arrayBuffer()), { flag: "wx" });
}
assert.equal(overviewReport(summary, undefined, progress).length, 1);
const empty = orderReport([{ ...order, budget_idr:null, buyer_alias:"00071" }], null);
assert.equal(empty.rows[0][5], null);
assert.equal(empty.rows[0][6], null);
assert.equal(orderReport([{...order,budget_idr:0}], lots).rows[0][6], 0);
assert.throws(() => workbook([{...empty, rows:[["a"]]}], true), /Jumlah/);
for (const [type, ext] of [["application/pdf","pdf"],["image/png","png"],["image/jpeg","jpg"]]) {
  const proof = new Blob(["fixture"], { type });
  downloadProof("demo", proof);
  assert.equal(await files.get("bukti-demo."+ext).text(), "fixture");
}
assert.throws(() => downloadProof("demo", new Blob(["x"], {type:"text/html"})), /didukung/);

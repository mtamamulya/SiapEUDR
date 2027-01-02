import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

process.env.NEXT_PUBLIC_TEAM_API = "true";
process.env.NEXT_PUBLIC_TEAM_DEMO = "true";
process.env.NEXT_PUBLIC_DEMO_MODE = "false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB = "false";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/lib/")) {
      const base = new URL("./src/" + specifier.slice(2), import.meta.url);
      for (const suffix of [".ts", "/index.ts"]) {
        const url = new URL(base.href + suffix);
        if (existsSync(url)) return { shortCircuit: true, url: url.href };
      }
    }
    return next(specifier, context);
  },
});

const team = await import("./src/lib/api/team.ts");
const detail = await import("./src/lib/order-detail.ts");
const { ApiError } = await import("./src/lib/types.ts");
const { canOpen } = await import("./src/lib/access.ts");

const orderId = "1".repeat(24);
const orderBody = (version, due_on = "2027-01-05") => ({
  id: orderId,
  buyer_alias: "UJI",
  country: "DE",
  commodity: "ARABIKA",
  grade: "A",
  target_kg: 1000,
  budget_idr: 100000,
  start_on: "2027-01-01",
  due_on,
  priority: "BALANCED",
  status: "DRAFT",
  version,
});

async function setupFetch(t, route) {
  globalThis.window = Object.assign(new EventTarget(), { isSecureContext: true });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls.push({ url, init });
    if (url === "/v1/session" && init.method === "POST") {
      return Response.json({ access_token: "unit-session" });
    }
    if (url === "/v1/me") {
      return Response.json({
        id: "manager",
        username: "pengurus",
        coop_code: "UJI",
        role: "MANAGER",
        is_demo: true,
      });
    }
    if (url === "/v1/session" && init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    return route(url, init);
  });
  await team.loginTeam(new FormData());
  t.after(async () => {
    await team.logoutTeam().catch(() => {});
    delete globalThis.window;
  });
  return calls;
}

test("GET order memvalidasi ETag/version dan PATCH mengirim If-Match serta Idempotency-Key", async (t) => {
  const calls = await setupFetch(t, (url, init) => {
    assert.equal(url, "/v1/orders/" + orderId);
    if (init.method === "PATCH") {
      assert.equal(init.headers["If-Match"], '"4"');
      assert.equal(init.headers["Idempotency-Key"], "revise-key");
      assert.deepEqual(JSON.parse(init.body), { due_on: "2027-01-04" });
      return new Response(JSON.stringify(orderBody(5, "2027-01-04")), {
        headers: { "Content-Type": "application/json", ETag: '"5"' },
      });
    }
    return new Response(JSON.stringify(orderBody(4)), {
      headers: { "Content-Type": "application/json", ETag: '"4"' },
    });
  });

  const current = await team.teamOrderDetail(orderId);
  assert.equal(current.version, 4);
  assert.equal(current.etag, '"4"');
  assert.equal(current.order.order_version, 4);
  const revised = await team.teamUpdateOrderTerms(
    orderId,
    { due_on: "2027-01-04" },
    current.etag,
    "revise-key"
  );
  assert.equal(revised.version, 5);
  assert.equal(revised.etag, '"5"');
  assert.equal(calls.filter((call) => call.url === "/v1/orders/" + orderId).length, 2);
});

test("409 mempertahankan isian dan menandai konflik; 422 memetakan tenggat", async (t) => {
  let patchCount = 0;
  const calls = await setupFetch(t, (url) => {
    if (url.endsWith("/orders/" + orderId)) {
      patchCount += 1;
      if (patchCount === 1) {
        return new Response(JSON.stringify({
          detail: { code: "STALE_ORDER", message: "Versi pesanan berubah." },
        }), { status: 409 });
      }
    }
    return new Response(JSON.stringify({
      detail: {
        code: "INVALID_ORDER",
        errors: [{ loc: ["due_on"], msg: "Tenggat harus pada atau setelah tanggal awal." }],
      },
    }), { status: 422 });
  });

  await assert.rejects(
    team.teamUpdateOrderTerms(orderId, { due_on: "2027-01-04" }, '"4"', "conflict-key"),
    (error) => {
      const result = detail.classifyRevisionFailure("2027-01-04", error);
      assert.equal(error.status, 409);
      assert.equal(result.kind, "conflict");
      assert.equal(result.dueOn, "2027-01-04");
      return true;
    }
  );
  await assert.rejects(
    team.teamUpdateOrderTerms(orderId, { due_on: "2026-12-31" }, '"4"', "invalid-key"),
    (error) => {
      const result = detail.classifyRevisionFailure("2026-12-31", error);
      assert.equal(result.kind, "invalid");
      assert.equal(result.dueOn, "2026-12-31");
      assert.equal(result.fields.due_on, "Tenggat harus pada atau setelah tanggal awal.");
      return true;
    }
  );
  assert.equal(calls.filter((call) => call.url === "/v1/orders/" + orderId).length, 2);
});

test("strategi ganda tampil satu set label; versi berbeda usang; G2/G3 tetap terkunci", () => {
  assert.deepEqual(
    detail.uniquePlanStrategies(["BALANCED", "INCLUSIVE", "BALANCED"]),
    ["BALANCED", "INCLUSIVE"]
  );
  assert.equal(detail.plansAreStale({ order_version: 3 }, 4), true);
  assert.equal(detail.plansAreStale({ order_version: 4, stale: true }, 4), true);
  assert.equal(detail.plansAreStale({ order_version: 4 }, 4), false);
  assert.equal(detail.canExecuteG2(2000, 1000, false), false);
  assert.equal(detail.canExecuteG2(999, 1000, true), false);
  assert.equal(detail.canDownloadFinalPackage("PUBLISHED", false), false);
  assert.equal(detail.inclusiveDeadlineDays("2027-01-01", "2027-01-05"), 5);
});

test("detail pengurus dibatasi untuk FIELD dan error 404 dikenali sebagai tidak ditemukan", () => {
  assert.equal(canOpen("FIELD", "/pesanan/" + orderId), false);
  assert.equal(canOpen("MANAGER", "/pesanan/" + orderId), true);
  assert.equal(detail.isOrderNotFound(new ApiError(404, "Pesanan tidak ditemukan.")), true);
  assert.equal(detail.isOrderNotFound(new ApiError(503, "Layanan tertunda.")), false);
});

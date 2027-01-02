// Pengujian unit C03: trace/polling, pin opsional, X-Task-Token, dan parser galat 422.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

process.env.NEXT_PUBLIC_TEAM_API = "true";
process.env.NEXT_PUBLIC_TEAM_DEMO = "true";
process.env.NEXT_PUBLIC_DEMO_MODE = "false";
process.env.NEXT_PUBLIC_SYNTHETIC_LAB = "false";

registerHooks({
  resolve(s, c, next) {
    if (s.startsWith("@/lib/")) {
      return {
        shortCircuit: true,
        url: new URL("./src/" + s.slice(2) + ".ts", import.meta.url).href,
      };
    }
    return next(s, c);
  },
});

const trace = await import("./src/lib/trace.ts");
const validation = await import("./src/lib/validation.ts");
const team = await import("./src/lib/api/team.ts");

const oid = "1".repeat(24);
const tid = "2".repeat(24);
const lot = "3".repeat(24);
const gid = "a".repeat(24);
const sig = "b".repeat(64);
const validToken = `${gid}.${sig}`;

async function setupFetch(t, handler) {
  globalThis.window = Object.assign(new EventTarget(), { isSecureContext: true });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  t.after(async () => {
    await team.logoutTeam().catch(() => {});
    delete globalThis.window;
  });
  return calls;
}

test("trace: mempertahankan created_at, aman terhadap jeda seq, dan deduplikasi", () => {
  const parsed = trace.parseTrace([
    {
      seq: 7,
      tool: "optimize_order",
      result_code: "OPTIMAL",
      duration_ms: 42,
      summary: "8.500 kg kandidat.",
      next_action: "REVIEW_PLAN",
      created_at: "2027-01-02T03:04:05Z",
    },
    {
      seq: 4,
      tool: "check_documents",
      result_code: "MISSING",
      duration_ms: 15,
      summary: "6 kasus kurang bukti.",
      next_action: "MANAGER",
      created_at: null,
    },
    {
      seq: 4,
      tool: "check_documents",
      result_code: "MISSING",
      duration_ms: 16,
      summary: "Duplikat seq terbaru.",
      next_action: "MANAGER",
      created_at: "2027-01-02T03:00:00Z",
    },
  ]);

  assert.equal(parsed.length, 2);
  assert.deepEqual(
    parsed.map((e) => e.seq),
    [4, 7]
  );
  assert.equal(parsed[0].summary, "Duplikat seq terbaru.");
  assert.equal(parsed[1].created_at, "2027-01-02T03:04:05Z");
  assert.match(trace.formatEventTime(parsed[1].created_at), /WIB$/);
  assert.equal(trace.formatEventTime(null), "Belum tersedia");
  assert.equal(trace.formatEventTime("invalid"), "Belum tersedia");

  const merged = trace.mergeTraceEvents(parsed, [
    {
      seq: 9,
      tool: "draft_recovery",
      result_code: "WAIT_G1",
      duration_ms: 8,
      summary: "Menunggu izin G1.",
      next_action: "MANAGER",
      created_at: "2027-01-02T03:05:00Z",
    },
    parsed[0],
  ]);
  assert.deepEqual(
    merged.map((e) => e.seq),
    [4, 7, 9]
  );
});

test("polling 2 detik hanya aktif saat CHECKING/RUNNING dan berhenti pada status jeda", () => {
  assert.equal(trace.shouldPollEvents("CHECKING", null), true);
  assert.equal(trace.shouldPollEvents(null, "CHECKING"), true);
  assert.equal(trace.shouldPollEvents(null, "RUNNING"), true);
  for (const state of [
    "DRAFT",
    "WAITING_DATA",
    "WAIT_G1",
    "WAIT_G2",
    "WAIT_G3",
    "WAITING_REPLIES",
    "READY",
    "ALLOCATED",
    "PUBLISHED",
    "BLOCKED",
  ]) {
    assert.equal(trace.shouldPollEvents(state, null), false, state);
    assert.equal(trace.shouldPollEvents(null, state), false, state);
  }
  assert.equal(trace.shouldPollEvents("CHECKING", "WAIT_G1"), false);
});

test("validation: pin opsional validasi pasangan, rentang, dan format desimal", () => {
  assert.deepEqual(validation.validatePinInputs("", ""), {});
  assert.deepEqual(validation.validatePinInputs("96.8010", "4.6210"), {
    pin: { lon: 96.801, lat: 4.621 },
  });
  assert.ok(validation.validatePinInputs("96.8010", "").error);
  assert.ok(validation.validatePinInputs("96,8010", "4.6210").error);
  assert.ok(validation.validatePinInputs("181", "4.6").error);
  assert.ok(validation.validatePinInputs("96.8", "-91").error);
});

test("validation: parser galat 422 impor (per baris) & pesanan (per kolom)", () => {
  const importErrs = validation.parseImportErrors({
    code: "INVALID_IMPORT",
    message: "Periksa galat pada berkas impor.",
    errors: [
      { file: "stock_csv", line: 3, message: "kg: Input should be greater than 0" },
      { file: "plots_geojson", line: null, message: "GeoJSON tidak valid." },
    ],
  });
  assert.equal(importErrs.length, 2);
  assert.deepEqual(importErrs[0], {
    file: "stock_csv",
    line: 3,
    message: "kg: Input should be greater than 0",
  });
  assert.equal(importErrs[1].line, null);

  const fastapiArr = validation.parseOrderFieldErrors([
    { loc: ["body", "due_on"], msg: "Tenggat harus pada atau setelah tanggal awal." },
    { loc: ["body"], msg: "Permintaan tidak lengkap." },
  ]);
  assert.equal(
    fastapiArr.fields.due_on,
    "Tenggat harus pada atau setelah tanggal awal."
  );
  assert.deepEqual(fastapiArr.general, ["Permintaan tidak lengkap."]);

  const customObj = validation.parseOrderFieldErrors({
    code: "INVALID_ORDER",
    errors: [{ loc: ["budget_idr"], msg: "Harus lebih dari 0." }],
  });
  assert.equal(customObj.fields.budget_idr, "Harus lebih dari 0.");
  assert.equal(
    validation.sanitizeTokenError(`Gagal pada ${validToken}`),
    "Gagal pada [token]"
  );
});

test("team: replyTask menyertakan pin hanya jika diisi, dan grant/revoke memakai Idempotency-Key", async (t) => {
  const bearerToken = crypto.randomUUID();
  const calls = await setupFetch(t, (url, init) => {
    if (url === "/v1/session" && init.method === "POST") {
      return Response.json({ access_token: bearerToken });
    }
    if (url === "/v1/me") {
      return Response.json({
        id: "mgr",
        username: "pengurus",
        coop_code: "UJI",
        role: "MANAGER",
        is_demo: true,
      });
    }
    if (url === "/v1/session" && init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (url.endsWith("/access") && init.method === "POST") {
      return Response.json(
        { item_id: tid, token: validToken, expires_at: "2027-01-02T10:00:00Z" },
        { status: 201 }
      );
    }
    if (url.endsWith("/access") && init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    return Response.json({});
  });

  await team.loginTeam(new FormData());
  await team.replyTask(tid, lot, "Tanpa pin", "k-no-pin");
  await team.replyTask(tid, lot, "Dengan pin", "k-pin", { lon: 96.8, lat: 4.6 });
  const grant = await team.grantTaskAccess(tid, "k-grant");
  await team.revokeTaskAccess(tid, "k-revoke");

  const replyNoPin = calls.find((c) => c.init.headers?.["Idempotency-Key"] === "k-no-pin");
  const replyWithPin = calls.find((c) => c.init.headers?.["Idempotency-Key"] === "k-pin");
  assert.equal("pin" in JSON.parse(replyNoPin.init.body), false);
  assert.deepEqual(JSON.parse(replyWithPin.init.body).pin, { lon: 96.8, lat: 4.6 });
  assert.equal(grant.token, validToken);
  assert.ok(calls.some((c) => c.init.headers?.["Idempotency-Key"] === "k-grant"));
  assert.ok(calls.some((c) => c.init.headers?.["Idempotency-Key"] === "k-revoke"));
});

test("team: X-Task-Token untuk kasus aktif, 404/expired/revoked, dan token salah tanpa bocor", async (t) => {
  let mode = "active";
  const calls = await setupFetch(t, (url, init) => {
    assert.equal(init.headers?.Authorization, undefined);
    assert.equal(init.headers?.["X-Task-Token"], validToken);
    if (mode === "active") {
      if ((init.method ?? "GET") === "GET") {
        return Response.json({
          id: tid,
          farmer_code: "F085",
          lot_ids: [lot],
          due_on: "2027-01-02",
          potential_kg: 100,
          status: "OPEN",
          evidence: [],
        });
      }
      return Response.json(
        { id: "r1", text: "ok", pin: null, analysis: { summary: "s", question: "q", mode: "LOCAL_RULES" } },
        { status: 201 }
      );
    }
    if (mode === "expired") {
      return Response.json(
        { detail: { code: "TOKEN_EXPIRED", message: "Kedaluwarsa" } },
        { status: 401 }
      );
    }
    if (mode === "revoked") {
      return Response.json(
        { detail: { code: "TOKEN_REVOKED", message: "Dicabut" } },
        { status: 403 }
      );
    }
    return Response.json(
      { detail: { code: "TASK_NOT_FOUND", message: "Tugas tidak ditemukan atau akses berakhir." } },
      { status: 404 }
    );
  });

  const task = await team.readCaseByToken(tid, validToken);
  assert.equal(task.id, tid);
  await team.replyCaseByToken(tid, validToken, lot, "Titik kemarin tempat jemur", "k-farmer", {
    lon: 96.81,
    lat: 4.62,
  });
  assert.equal(calls[1].init.headers["Idempotency-Key"], "k-farmer");

  mode = "expired";
  await assert.rejects(
    team.readCaseByToken(tid, validToken),
    (e) => e.status === 401 && e.code === "TOKEN_EXPIRED"
  );
  mode = "revoked";
  await assert.rejects(
    team.readCaseByToken(tid, validToken),
    (e) => e.status === 403 && e.code === "TOKEN_REVOKED"
  );
  mode = "notfound";
  await assert.rejects(
    team.readCaseByToken(tid, validToken),
    (e) => e.status === 404 && e.code === "TASK_NOT_FOUND"
  );
  await assert.rejects(
    team.readCaseByToken(tid, "token-palsu"),
    (e) => e.status === 403 && !e.message.includes("token-palsu")
  );
});

test("team: 422 menyimpan detail.errors, dan 429/503 tidak auto-retry", async (t) => {
  const bearerToken = crypto.randomUUID();
  let importCalls = 0;
  let createCalls = 0;
  await setupFetch(t, (url, init) => {
    if (url === "/v1/session" && init.method === "POST") {
      return Response.json({ access_token: bearerToken });
    }
    if (url === "/v1/me") {
      return Response.json({
        id: "mgr",
        username: "pengurus",
        coop_code: "UJI",
        role: "MANAGER",
        is_demo: true,
      });
    }
    if (url === "/v1/session" && init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }
    if (url === "/v1/imports") {
      importCalls += 1;
      return Response.json(
        {
          detail: {
            code: "INVALID_IMPORT",
            message: "Periksa galat.",
            errors: [{ file: "stock_csv", line: 2, message: "Duplikat" }],
          },
        },
        { status: 422 }
      );
    }
    if (url === "/v1/orders") {
      createCalls += 1;
      return Response.json(
        { detail: { code: "BUSY", message: "Coba lagi." } },
        { status: 503 }
      );
    }
    if (url.startsWith("/v1/orders/" + oid + "/events")) {
      return Response.json([
        {
          seq: 5,
          tool: "check_documents",
          result_code: "OK",
          duration_ms: 9,
          summary: "Selesai",
          next_action: "NEXT",
          created_at: "2027-01-02T01:00:00Z",
        },
      ]);
    }
    return Response.json({});
  });

  await team.loginTeam(new FormData());
  await assert.rejects(
    team.previewBatch(new FormData(), "k-imp"),
    (e) => e.status === 422 && validation.parseImportErrors(e.details).length === 1
  );
  assert.equal(importCalls, 1);

  await assert.rejects(
    team.teamCreate(
      {
        buyer_alias: "DE-01",
        country: "DE",
        commodity: "ARABIKA",
        grade: "A",
        target_kg: 10000,
        budget_idr: 900000000,
        start_on: "2026-12-29",
        due_on: "2027-01-02",
        priority: "INCLUSIVE",
      },
      "k-ord"
    ),
    (e) => e.status === 503
  );
  assert.equal(createCalls, 1);

  const nextEvents = await team.fetchTraceAfter(oid, 3);
  assert.equal(nextEvents[0].seq, 5);
  assert.equal(nextEvents[0].created_at, "2027-01-02T01:00:00Z");
});

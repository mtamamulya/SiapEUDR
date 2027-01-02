// B02/B03 v0.3.0. Requests stay on the current origin. The session exists only in memory.
import { ApiError, type Approval, type Order, type CreateOrderInput, type OrderPriority, type StockGroup,
  type StockSummary, type LotItem, type UserMe, type PlotCheck } from "@/lib/types";
import type { GeoFeatureCollection, GeoFeatureItem } from "@/lib/geo-preview";
import { parseTrace, mergeTraceEvents, type TraceEvent } from "@/lib/trace";
import { sanitizeTokenError, type GeoPin } from "@/lib/validation";

export const TEAM = process.env.NEXT_PUBLIC_TEAM_API === "true";
export const TEAM_DEMO = TEAM && process.env.NEXT_PUBLIC_TEAM_DEMO === "true";
let bearer = "";

interface ServerOrder extends Omit<Order, "order_version"> { version: number }
export interface OrderSnapshot {
  order: Order;
  version: number;
  etag: string;
}
interface Lot extends Pick<LotItem,"id"|"lot_code"|"farmer_code"|"plot_code"|"ready_on"|"geo_status"> {
  plot_id: string; kg: number; bucket: StockGroup; evidence_state: "MISSING"|"COMPLETE";
}
interface Stock { items: Lot[]; lot_count: number; total_kg: number; by_bucket_kg: Record<StockGroup,number> }
interface Raster { source?: string; coverage_pct: number; signal_ha: number|null }
interface Screening {
  id:string; plot_code:string; geom:GeoFeatureItem["geometry"];
  check: { plot_code:string; deed_area_ha:number; plot_area_ha:number; status:PlotCheck["status"];
    synthetic:boolean; reasons:string[]; forest_2020:Raster; loss:Raster; overlap:Raster };
}
export interface Pending {
  id:string; order_id:string; gate:"G1"; order_version:number; subject_id:string;
  revision:number; mode:"FIELD"|"CONTACT"; due_at:string; reason:string; potential_kg:number;
  cases:{farmer_code:string; lot_ids:string[]; potential_kg:number; due_on:string}[];
}
export interface Run {
  order_id:string; order_version:number; snapshot_id:string; stage:string; pending:Pending|null;
  available_kg:number; shortfall_kg:number;
}
export interface Task {
  id:string; order_id:string; order_version:number; type:"FIELD_TASK"|"SIMULATED_CONTACT_BATCH";
  farmer_code:string; due_on:string; potential_kg:number; lot_ids:string[];
  status:"OPEN"|"PENDING_REVIEW"|"COMPLETED"|"SUPERSEDED";
  latest_reply?:{text:string; pin?:GeoPin|null; analysis:{summary:string; question:string; mode:string; action?:string; flag_old_pin?:boolean}}|null;
  evidence:{id:string; status:"PENDING"|"ACCEPTED"|"REJECTED"; filename:string; review_reason?:string}[];
}
export interface CaseAccessGrant {
  grant_id?:string; item_id:string; token:string; expires_at:string;
}
export interface Batch { id:string; lot_count:number; plot_count:number; received_kg:number }
export interface OrderPlan {
  id: string;
  strategies: OrderPriority[];
  reasons: string[];
  lot_ids: string[];
  lot_versions: Record<string, number>;
  kg: number;
  cost_idr: number;
  farmer_count: number;
  ready_on: string;
  solver_status: "OPTIMAL" | "FEASIBLE" | "UNKNOWN" | "INFEASIBLE";
}
export interface OrderPlans {
  snapshot_id:string; order_version:number; available_kg:number; shortfall_kg:number;
  solver_status: "OPTIMAL" | "FEASIBLE" | "UNKNOWN" | "INFEASIBLE";
  reason: string | null;
  by_strategy: Record<OrderPriority, { status: "OPTIMAL" | "FEASIBLE" | "UNKNOWN" | "INFEASIBLE"; reason: string | null }>;
  skipped_kg: Record<string, number>;
  plans: OrderPlan[];
  elapsed_ms: number;
  stale?: boolean;
}
const id = (value:string) => {
  if (!/^[0-9a-f]{24}$/.test(value)) throw new Error("ID server tidak valid.");
  return value;
};

function invalidate() {
  bearer = "";
  window.dispatchEvent(new Event("siapeudr:signed-out"));
}
async function send(path:string, init:RequestInit={}):Promise<Response> {
  if (!TEAM || typeof window === "undefined" || process.env.NEXT_PUBLIC_DEMO_MODE === "true"
      || process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true") throw new ApiError(403,"Mode API tidak sesuai.");
  const login = path === "/session" && init.method === "POST";
  if (login && !window.isSecureContext) throw new ApiError(403,"Gunakan HTTPS atau localhost untuk masuk.");
  const session = bearer;
  if (!login && !session) throw new ApiError(401, "Masuk ke koperasi untuk melanjutkan.");
  const response = await fetch("/v1"+path, {
    ...init, cache:"no-store", redirect:"error", credentials:"omit",
    headers: {
      ...(!login ? {Authorization:"Bearer "+session} : {}),
      ...(typeof init.body === "string" ? {"Content-Type":"application/json"} : {}),
      ...init.headers,
    },
  });
  if (!login && session !== bearer) throw new ApiError(401, "Sesi telah berubah.");
  if (response.headers.get("x-siapeudr-data") === "synthetic") throw new ApiError(503,"Alamat mengarah ke lab.");
  if (!response.ok) {
    if (!login && response.status === 401) invalidate();
    const rawDetail = (await response.json().catch(()=>null))?.detail;
    const message = typeof rawDetail === "string"
      ? rawDetail
      : typeof rawDetail?.message === "string"
        ? rawDetail.message
        : Array.isArray(rawDetail)
          ? "Periksa isian yang ditandai."
          : "Permintaan gagal ("+response.status+").";
    throw new ApiError(response.status, sanitizeTokenError(message), rawDetail?.code, rawDetail);
  }
  return response;
}
async function request<T>(path:string, init:RequestInit={}, file=false):Promise<T> {
  const response = await send(path, init);
  if (response.status === 204) return undefined as T;
  if (file) return await response.blob() as T;
  return await response.json() as T;
}
async function requestWithEtag<T>(path:string, init:RequestInit={}) {
  const response = await send(path, init);
  return { body: await response.json() as T, etag: response.headers.get("ETag") };
}

function write<T>(path:string, data:object, key:string) {
  return request<T>(path,{method:"POST",headers:{"Idempotency-Key":key},
    body:data instanceof FormData ? data : JSON.stringify(data)});
}

export async function loginTeam(form:FormData) {
  const answer = await request<{access_token:string}>("/session", {
    method:"POST", body:JSON.stringify({coop_code:form.get("coop_code"),
      username:form.get("username"), password:form.get("password")}),
  });
  if (!answer.access_token || typeof answer.access_token !== "string") throw Error("Sesi tidak valid.");
  bearer=answer.access_token;
  try { return await teamMe(); }
  catch (error) {
    await logoutTeam().catch(()=>{});
    throw error;
  }
}
export async function logoutTeam() {
  try { await request("/session",{method:"DELETE"}); }
  finally { invalidate(); }
}
export async function teamMe():Promise<UserMe> {
  const u=await request<{id:string;username:string;coop_code:string;role:UserMe["role"];is_demo:boolean}>("/me");
  if (u.is_demo !== TEAM_DEMO) throw new ApiError(403,"Mode data web dan server berbeda.");
  return {id:u.id, name:u.username, cooperative_name:u.coop_code, role:u.role, is_demo:u.is_demo};
}
export function mapOrder({version,...row}:ServerOrder):Order {
  if (!Number.isInteger(version) || version<1) throw new Error("Versi pesanan tidak valid.");
  return {...row, order_version:version};
}
function checkedOrderSnapshot(body:ServerOrder, etag:string|null):OrderSnapshot {
  const order=mapOrder(body);
  if (typeof etag !== "string") throw new Error("ETag pesanan tidak tersedia dari server.");
  const match=/^"([1-9][0-9]{0,17})"$/.exec(etag);
  if (!match || Number(match[1])!==body.version) {
    throw new Error("ETag dan versi pesanan dari server tidak cocok.");
  }
  return {order,version:body.version,etag};
}
export async function teamOrderDetail(orderId:string):Promise<OrderSnapshot> {
  const result=await requestWithEtag<ServerOrder>("/orders/"+id(orderId));
  return checkedOrderSnapshot(result.body,result.etag);
}
export async function teamUpdateOrderTerms(
  orderId:string,
  changes:Partial<CreateOrderInput>,
  etag:string,
  key:string
):Promise<OrderSnapshot> {
  if (!/^"[1-9][0-9]{0,17}"$/.test(etag)) throw new Error("ETag pesanan tidak valid.");
  const result=await requestWithEtag<ServerOrder>("/orders/"+id(orderId),{
    method:"PATCH",
    headers:{"If-Match":etag,"Idempotency-Key":key},
    body:JSON.stringify(changes),
  });
  return checkedOrderSnapshot(result.body,result.etag);
}
export async function teamOrders() {
  const orders:Order[]=[];
  const seen=new Set<string>();
  while (true) {
    const rows=await request<ServerOrder[]>("/orders?limit=100&offset="+orders.length);
    for (const row of rows) {
      if (seen.has(row.id)) throw new Error("Daftar pesanan berubah. Muat ulang.");
      seen.add(id(row.id));
      orders.push(mapOrder(row));
    }
    if (rows.length<100) return orders;
  }
}
export const teamCreate = async (body:CreateOrderInput, key:string) =>
  mapOrder(await write<ServerOrder>("/orders",body,key));

export async function teamInventory() {
  const lots:Lot[]=[];
  const seen = new Set<string>();
  const totals:StockSummary={total:0,ready:0,missing:0,held:0,allocated:0};
  while (true) {
    const page=await request<Stock>("/lots?limit=1000&offset="+lots.length);
    for (const lot of page.items) {
      if (seen.has(lot.id)) throw new Error("Lot ganda. Muat ulang stok.");
      seen.add(id(lot.id));
      totals[lot.bucket]+=lot.kg;
      totals.total+=lot.kg;
      lots.push(lot);
    }
    if (lots.length===page.lot_count) {
      if (totals.total!==page.total_kg || (["allocated","missing","ready","held"] as const)
        .some(k=>totals[k]!==page.by_bucket_kg[k])) throw new Error("Ringkasan stok berubah.");
      break;
    }
    if (!page.items.length || lots.length>page.lot_count) throw new Error("Daftar stok tidak lengkap.");
  }
  const items:LotItem[]=lots.map(x=>({id:x.id, lot_code:x.lot_code, farmer_code:x.farmer_code,
    plot_code:x.plot_code, ready_on:x.ready_on, geo_status:x.geo_status, weight_kg:x.kg,
    group:x.bucket, evidence_status:x.evidence_state, hold_reason:null}));
  return {items,summary:totals, plots:new Map(lots.map(x=>[x.plot_code,x.plot_id]))};
}
async function screening(code:string, plotId?:string) {
  if (!plotId) throw new Error("ID kebun tidak tersedia.");
  const result=await request<Screening>("/plots/"+id(plotId)+"/checks");
  if (result.id!==plotId || result.plot_code!==code || result.check.plot_code!==code ||
      result.check.synthetic!==TEAM_DEMO) throw new Error("Data kebun atau sumber tidak sesuai.");
  return result;
}
export async function teamPlot(code:string):Promise<PlotCheck> {
  const {plots}=await teamInventory();
  const {check:c}=await screening(code,plots.get(code));
  return {plot_code:code, deed_ha:c.deed_area_ha, polygon_ha:c.plot_area_ha, status:c.status,
    coverage_pct:c.overlap.coverage_pct, cover_2020_ha:c.forest_2020.signal_ha, loss_after_2020_ha:c.loss.signal_ha,
    overlap_ha:c.overlap.signal_ha, hold_reason:c.reasons.join(", ") || null,
    source:[c.forest_2020.source,c.loss.source].filter(Boolean).join(" + ") || null, year:null, synthetic:c.synthetic};
}
export async function teamMap(signal:AbortSignal, only?:string):Promise<GeoFeatureCollection> {
  const {plots}=await teamInventory();
  const rows=[...plots].filter(([code])=> !only || code===only);
  const features:GeoFeatureItem[]=[];
  for (let i=0;i<rows.length;i+=5) {
    signal.throwIfAborted();
    const group=await Promise.all(rows.slice(i,i+5).map(([code, plot])=>screening(code,plot)));
    for (const r of group) features.push({type:"Feature",geometry:r.geom,
      properties:{plot_code:r.plot_code,deed_ha:r.check.deed_area_ha,synthetic:r.check.synthetic}});
  }
  return {type:"FeatureCollection",features};
}
export async function teamRun(order:Order) {
  if(order.status==="DRAFT") return null;
  try {
    const run=await request<Run>("/orders/"+id(order.id)+"/runs");
    if (run.order_id!==order.id || run.order_version!==order.order_version ||
        (run.pending && (run.stage!=="WAIT_G1" || run.pending.order_id!==order.id ||
        run.pending.order_version!==order.order_version || run.pending.gate!=="G1"))) {
      throw new ApiError(409,"Versi izin berbeda. Muat ulang.");
    }
    return run;
  } catch(error) {
    if(error instanceof ApiError && error.code==="RUN_NOT_FOUND") return null;
    throw error;
  }
}
export async function teamApprovals():Promise<Approval[]> {
  const result:Approval[]=[];
  for (const order of await teamOrders()) {
    const run=await teamRun(order);
    if (!run?.pending) continue;
    // B03 checks the current stock fingerprint on /plans and on G1 writes.
    try { await readPlans(order,run); }
    catch (error) {
      if (error instanceof ApiError && error.status===409) continue;
      throw error;
    }
    const p=run.pending;
    result.push({id:p.id,order_id:p.order_id,gate:p.gate,active:true,subject_id:p.subject_id,
      revision:p.revision,due_on:p.due_at,summary:p.reason});
  }
  return result;
}
export const runOrder=(order:Order,key:string)=>write<Run>("/orders/"+id(order.id)+"/runs",
  {order_version:order.order_version},key);
export async function readPlans(order:Order,run:Run) {
  const result=await request<OrderPlans>("/orders/"+id(order.id)+"/plans");
  if (!run.snapshot_id || run.snapshot_id!==result.snapshot_id || result.order_version!==order.order_version) {
    throw new ApiError(409,"Versi rencana berbeda. Periksa ulang.");
  }
  return result;
}
export async function teamOrderPlans(orderId:string):Promise<OrderPlans> {
  return request<OrderPlans>("/orders/"+id(orderId)+"/plans");
}
export function decide(p:Pending, choice:"APPROVE"|"REJECT",reason:string,key:string) {
  if (p.gate!=="G1" || (choice==="REJECT"&&!reason.trim())) throw Error("Keputusan G1 tidak lengkap.");
  return write<Run>("/approvals/"+id(p.id)+"/decision",{
    order_id:p.order_id,gate:p.gate,order_version:p.order_version,subject_id:p.subject_id,
    revision:p.revision,decision:choice,reason:reason.trim()},key);
}
export const teamTasks=()=>request<Task[]>("/tasks");
export async function fetchTraceAfter(order:string, afterSeq=0, signal?:AbortSignal):Promise<TraceEvent[]> {
  const safeAfter=Number.isSafeInteger(afterSeq) && afterSeq>=0 ? afterSeq : 0;
  const rows=await request<unknown[]>("/orders/"+id(order)+"/events?after_seq="+safeAfter+"&limit=200",{signal});
  if (!Array.isArray(rows)) throw new Error("Jejak tidak valid.");
  return parseTrace(rows);
}
export async function teamTrace(order:string):Promise<TraceEvent[]> {
  let combined:TraceEvent[]=[];
  let afterSeq=0;
  while (true) {
    const batch=await fetchTraceAfter(order,afterSeq);
    if (!batch.length) return combined;
    combined=mergeTraceEvents(combined,batch);
    afterSeq=combined[combined.length-1].seq;
    if (batch.length<200) return combined;
  }
}
export const replyTask=(task:string,lot:string,text:string,key:string,pin?:GeoPin)=>
  write("/tasks/"+id(task)+"/replies",{lot_id:id(lot),text,...(pin?{pin}:{})},key);
export const grantTaskAccess=(task:string,key:string)=>
  write<CaseAccessGrant>("/tasks/"+id(task)+"/access",{},key);
export const revokeTaskAccess=(task:string,key:string)=>
  request<void>("/tasks/"+id(task)+"/access",{method:"DELETE",headers:{"Idempotency-Key":key}});
export const uploadProof=(task:string,data:FormData,key:string)=>
  write("/tasks/"+id(task)+"/evidence",data,key);
export const readProof=(proof:string)=>request<Blob>("/evidence/"+id(proof)+"/file",{},true);
export const reviewProof=(proof:string,decision:"ACCEPT"|"REJECT",reason:string,key:string)=>
  write("/evidence/"+id(proof)+"/review",{decision,reason:reason.trim()},key);
export const previewBatch=(data:FormData,key:string)=>write<Batch>("/imports",data,key);
export const confirmBatch=(batch:Batch,key:string)=>write<{added_lots:number;added_kg:number}>(
  "/imports/"+id(batch.id)+"/commit",{},key);

const TOKEN_PATTERN = /^[a-f0-9]{24}\.[a-f0-9]{64}$/i;
async function taskTokenRequest<T>(itemId:string, token:string, path:string, init:RequestInit={}):Promise<T> {
  if (!TEAM || typeof window === "undefined" || process.env.NEXT_PUBLIC_DEMO_MODE === "true"
      || process.env.NEXT_PUBLIC_SYNTHETIC_LAB === "true") throw new ApiError(403,"Mode API tidak sesuai.");
  id(itemId);
  const cleanToken=token.trim();
  if (!TOKEN_PATTERN.test(cleanToken)) {
    throw new ApiError(403,"Tautan atau token akses tidak valid.","INVALID_TASK_TOKEN");
  }
  const response=await fetch("/v1"+path,{
    ...init, cache:"no-store", redirect:"error", credentials:"omit",
    headers:{
      "X-Task-Token":cleanToken,
      ...(typeof init.body === "string" ? {"Content-Type":"application/json"} : {}),
      ...init.headers,
    },
  });
  if (response.headers.get("x-siapeudr-data") === "synthetic") {
    throw new ApiError(503,"Alamat mengarah ke lab.");
  }
  if (!response.ok) {
    const rawDetail=(await response.json().catch(()=>null))?.detail;
    const message=typeof rawDetail?.message === "string"
      ? rawDetail.message
      : "Tautan tidak valid atau akses berakhir.";
    throw new ApiError(response.status,sanitizeTokenError(message),rawDetail?.code,rawDetail);
  }
  return await response.json() as T;
}

export const readCaseByToken=(itemId:string, token:string, signal?:AbortSignal)=>
  taskTokenRequest<Task>(itemId,token,"/tasks/"+id(itemId),{signal});
export const replyCaseByToken=(itemId:string, token:string, lotId:string, text:string, key:string, pin?:GeoPin)=>
  taskTokenRequest<{id:string; text:string; pin:GeoPin|null; analysis:{summary:string; question:string; mode:string; action?:string; flag_old_pin?:boolean}}>(
    itemId, token, "/tasks/"+id(itemId)+"/replies",
    {method:"POST", headers:{"Idempotency-Key":key}, body:JSON.stringify({lot_id:id(lotId),text,...(pin?{pin}:{})})}
  );
export const uploadCaseEvidenceByToken=(itemId:string, token:string, data:FormData, key:string)=>
  taskTokenRequest<Task["evidence"][number]>(
    itemId, token, "/tasks/"+id(itemId)+"/evidence",
    {method:"POST", headers:{"Idempotency-Key":key}, body:data}
  );

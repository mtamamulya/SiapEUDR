"""MongoDB-backed A02/G1 workflow and K03 plans for B03."""

from datetime import datetime
from time import perf_counter
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, PositiveInt, StringConstraints, model_validator

from agent.a02.checks import run_check
from agent.a03.service import propose
from api.database import (IdempotencyKey, database, failure, fingerprint, idempotent_write,
                          object_id, public_document, stock_fence, utc_now)
from api.orders import OrderDraft
from api.sessions import Manager
from planner import plan_lots, prioritize_evidence


router = APIRouter(tags=["Alur pesanan B03"])
TOOLS = ("get_inventory", "check_documents", "check_forest_overlap")
RunStage = Literal["WAIT_G1", "WAITING_REPLIES", "WAITING_DATA", "READY", "BLOCKED"]
SolverStatus = Literal["OPTIMAL", "FEASIBLE", "UNKNOWN", "INFEASIBLE"]
Strategy = Literal["FAST", "BALANCED", "INCLUSIVE"]


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order_version: PositiveInt
    field_user_id: str | None = None


class Case(BaseModel):
    farmer_id: str
    farmer_code: str
    lot_ids: list[str]
    potential_kg: int
    due_on: str


class PendingG1(BaseModel):
    id: str
    gate: Literal["G1"]
    order_id: str
    order_version: int
    subject_id: str
    revision: int
    snapshot_id: str
    mode: Literal["CONTACT", "FIELD"]
    cases: list[Case]
    potential_kg: int
    due_at: str
    reason: str


class RunView(BaseModel):
    id: str
    order_id: str
    order_version: int
    snapshot_id: str
    stage: RunStage
    status: Literal["WAITING_DATA", "READY", "BLOCKED"]
    totals: dict[str, int]
    available_kg: int
    shortfall_kg: int
    solver_status: SolverStatus
    pending: PendingG1 | None = None
    task_list_id: str | None = None


class G1Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["APPROVE", "REJECT"]
    order_version: PositiveInt
    subject_id: Annotated[str, StringConstraints(min_length=1, max_length=64)]
    revision: PositiveInt
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=250)] = ""
    gate: Literal["G1"] = "G1"
    order_id: str | None = None

    @model_validator(mode="after")
    def reason_for_rejection(self):
        if self.decision == "REJECT" and not self.reason:
            raise ValueError("Penolakan G1 memerlukan alasan.")
        return self


class ToolEvent(BaseModel):
    seq: int
    tool: str
    result_code: str
    duration_ms: int
    summary: str
    next_action: str
    created_at: datetime


class StrategyOutcome(BaseModel):
    status: SolverStatus
    reason: str | None


class LotPlan(BaseModel):
    id: str
    strategies: list[Strategy]
    reasons: list[str]
    lot_ids: list[str]
    lot_versions: dict[str, int]
    kg: int
    cost_idr: int
    farmer_count: int
    ready_on: str
    solver_status: SolverStatus


class PlanResult(BaseModel):
    snapshot_id: str
    order_version: int
    solver_status: SolverStatus
    reason: str | None
    by_strategy: dict[Strategy, StrategyOutcome]
    available_kg: int
    shortfall_kg: int
    skipped_kg: dict[str, int]
    plans: list[LotPlan]
    elapsed_ms: float


def order_scope(user, order_id):
    return {"_id": order_id, "coop_id": user["coop_id"]}


def get_order(db, user, order_id, session=None):
    order = db.orders.find_one(order_scope(user, order_id), session=session)
    if not order:
        raise failure(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
    return order


def _draft(order):
    return {key: order[key] for key in OrderDraft.model_fields}


def current_stock(db, order, demo_mode, session=None):
    scope = {"coop_id": order["coop_id"]}
    lots = list(db.lots.find(scope, session=session).sort("lot_code", 1))
    plot_ids = list({lot["plot_id"] for lot in lots})
    plots = {plot["_id"]: plot for plot in db.plots.find({**scope, "_id": {"$in": plot_ids}}, session=session)}
    checks = {check["plot_id"]: check for check in db.geo_checks.find(
        {**scope, "plot_id": {"$in": plot_ids}}, session=session)
        if check["plot_id"] in plots
        and check["layer_version"] == plots[check["plot_id"]]["layer_version"]
        and check["geometry_version"] == plots[check["plot_id"]]["geometry_version"]}
    documents, geometry, normalized = {}, {}, []
    for lot in lots:
        lot_id, plot_id = str(lot["_id"]), str(lot["plot_id"])
        check = checks.get(lot["plot_id"])
        geo_status = check["status"] if check else "UNKNOWN"
        separate = lot.get("physically_separate")
        assumed = separate is None and demo_mode and bool(check and check.get("synthetic"))
        separated = separate is True or assumed
        held = geo_status != "CLEAR" or lot["risk_flag"] != "CLEAR" or not separated
        allocated = bool(lot.get("reserved_ref") or lot.get("active_allocation_id"))
        documents[lot_id] = lot["evidence_state"]
        geometry[plot_id] = {"status": geo_status,
                             "coverage": check["overlap"]["coverage_pct"] if check else None,
                             "overlap_ha": check["overlap"]["signal_ha"] if check else None,
                             "reason": ", ".join(check["reasons"]) if check else "UNKNOWN",
                             "layer_version": check["layer_version"] if check else None,
                             "geometry_version": check["geometry_version"] if check else None}
        normalized.append({"lot_id": lot_id, "lot_code": lot["lot_code"], "lot_version": lot["version"],
                           "farmer_id": str(lot["farmer_id"]), "farmer_code": lot["farmer_code"], "plot_id": plot_id,
                           "kg": lot["kg"], "price_idr_kg": lot["price_idr_kg"], "ready_on": lot["ready_on"],
                           "commodity": lot["commodity"], "grade": lot["grade"], "reserved_ref": lot["reserved_ref"],
                           "active_allocation_id": str(lot["active_allocation_id"]) if lot.get("active_allocation_id") else None,
                           "reserved": allocated, "held": held, "physically_separate": separated,
                           "demo_assumed_separation": assumed, "geo_status": geo_status, "risk_flag": lot["risk_flag"],
                           "evidence_state": lot["evidence_state"], "eligible": not held and not allocated
                           and lot["evidence_state"] == "COMPLETE"})
    payload = {"order_version": order["version"], "lots": normalized, "geometry": geometry}
    return {**payload, "documents": documents, "fingerprint": fingerprint(payload)}


class SnapshotTools:
    """A02's read adapter over the same snapshot used by the planner."""

    def __init__(self, snapshot):
        self.snapshot = snapshot
        self.layer_version = fingerprint(snapshot["geometry"])

    def get_inventory(self, order_id, version):
        if (order_id, version) != (str(self.snapshot["order_id"]), self.snapshot["order_version"]):
            raise ValueError("Pesanan dan snapshot berbeda.")
        lots = [{**lot, "version": lot["lot_version"]} for lot in self.snapshot["lots"]]
        return {"snapshot_id": str(self.snapshot["_id"]), "lots": lots, "total_kg": sum(lot["kg"] for lot in lots)}

    def check_documents(self, snapshot_id, lot_ids):
        if snapshot_id != str(self.snapshot["_id"]):
            raise ValueError("Snapshot kedaluwarsa.")
        return {lot_id: self.snapshot["documents"][lot_id] for lot_id in lot_ids}

    def check_forest_overlap(self, plot_ids, layer_version):
        if layer_version != self.layer_version:
            raise ValueError("Versi layer berbeda.")
        return {plot_id: self.snapshot["geometry"][plot_id] for plot_id in plot_ids}


def event(tool, result_code, summary, next_action, started):
    return {"tool": tool, "result_code": result_code, "summary": summary,
            "next_action": next_action, "duration_ms": round((perf_counter() - started) * 1_000)}


def append_events(db, order, events, session, run_id=None):
    state = db.orders.find_one_and_update({"_id": order["_id"], "coop_id": order["coop_id"],
                                           "version": order["version"]},
                                          {"$inc": {"event_seq": len(events)}}, return_document=True,
                                          session=session)
    if not state:
        raise failure(409, "STALE_ORDER", "Versi pesanan berubah.")
    start = state["event_seq"] - len(events) + 1
    common = {"coop_id": order["coop_id"], "order_id": order["_id"], "order_version": order["version"],
              "run_id": run_id or state.get("latest_run_id"), "created_at": utc_now()}
    db.tool_events.insert_many([{**entry, **common, "seq": seq}
                                for seq, entry in enumerate(events, start=start)], session=session)


def audit(db, user, order, action, subject_id, session, **details):
    db.audit_events.insert_one({"coop_id": order["coop_id"], "order_id": order["_id"],
                                "order_version": order["version"], "actor_id": user["_id"], "role": user["role"],
                                "action": action, "subject_id": subject_id, "created_at": utc_now(),
                                **details}, session=session)


def _field_user(db, coop_id, field_id, session):
    query = {"coop_id": coop_id, "role": "FIELD", "active": True}
    if field_id is not None:
        query["_id"] = field_id
    matches = list(db.users.find(query, {"_id": 1}, session=session).limit(2))
    if len(matches) != 1:
        raise failure(422, "FIELD_REQUIRED", "Pilih satu petugas FIELD aktif di koperasi ini.")
    return matches[0]["_id"]


def _run_scope(order):
    return {"coop_id": order["coop_id"], "order_id": order["_id"], "order_version": order["version"]}


def _latest_run(db, order, session=None):
    return db.runs.find_one({**_run_scope(order), "_id": order.get("latest_run_id")}, session=session)


def _view_run(db, run, session=None):
    scope = {key: run[key] for key in ("coop_id", "order_id", "order_version")}
    pending = db.approvals.find_one({**scope, "_id": run.get("pending_approval_id"), "status": "PENDING"},
                                    session=session)
    return {**public_document(run), "pending": {**pending["proposal"], "id": str(pending["_id"])} if pending else None}


def _create_proposal(db, order, run, cases, mode, session):
    proposal = propose({"order": {"order_id": str(order["_id"]), "version": order["version"],
                                 "snapshot_id": str(run["snapshot_id"]), "draft": _draft(order)}, "cases": cases}, mode)
    return db.approvals.insert_one({**_run_scope(order), "run_id": run["_id"], "status": "PENDING",
                                    "subject_id": proposal["subject_id"], "proposal": proposal,
                                    "created_at": utc_now(), "version": 1}, session=session).inserted_id


def _save_run(db, order, stock, field_id, session):
    scope = _run_scope(order)
    snapshot = db.snapshots.find_one_and_update({**scope, "fingerprint": stock["fingerprint"]},
                                                {"$setOnInsert": {**stock, "created_at": utc_now()}},
                                                upsert=True, return_document=True, session=session)
    subject = {"order_id": str(order["_id"]), "version": order["version"], "draft": _draft(order)}
    state = {**subject, "stage": "CHECKING", "missing": False,
             "confirmation": {**subject, "role": "MANAGER", "decision": "CONFIRM"}}
    tools = SnapshotTools(snapshot)
    for tool in TOOLS:
        state.update(run_check(state, tools, tool))
        if state["stage"] == "BLOCKED":
            raise failure(503, "ORDER_CHECK_FAILED", "Pemeriksaan pesanan gagal. Coba lagi.")
    started = perf_counter()
    draft = {**subject["draft"], "snapshot_id": str(snapshot["_id"]), "order_version": order["version"]}
    result = plan_lots(draft, snapshot["lots"])
    events = state["events"] + [event("optimize_order", result["solver_status"],
                                      f"{result['available_kg']} kg kandidat.", "REVIEW_PLAN", started)]
    saved_task = db.task_lists.find_one(scope, {"_id": 1}, session=session)
    run = {**scope, "_id": ObjectId(), "snapshot_id": snapshot["_id"], "created_at": utc_now(),
           "version": 1, "field_user_id": field_id, "totals": state["totals"],
           "available_kg": result["available_kg"], "shortfall_kg": result["shortfall_kg"],
           "solver_status": result["solver_status"],
           "stage": "READY" if result["plans"] else "BLOCKED", "status": "READY" if result["plans"] else "BLOCKED",
           "task_list_id": saved_task["_id"] if saved_task else None}
    db.approvals.update_many({**scope, "status": "PENDING"},
                             {"$set": {"status": "SUPERSEDED"}, "$inc": {"version": 1}}, session=session)
    if result["shortfall_kg"]:
        started = perf_counter()
        cases = prioritize_evidence(draft, snapshot["lots"])
        codes = {lot["farmer_id"]: lot["farmer_code"] for lot in snapshot["lots"]}
        for case in cases:
            case["farmer_code"] = codes[case["farmer_id"]]
        cases.sort(key=lambda case: (case["due_on"], -case["potential_kg"], case["farmer_code"]))
        if saved_task:
            run.update(stage="WAITING_REPLIES", status="WAITING_DATA")
        elif cases:
            rejected = list(db.approvals.find({**scope, "status": "REJECTED"}, {"proposal.mode": 1}, session=session))
            modes = {entry["proposal"]["mode"] for entry in rejected}
            if "FIELD" not in modes:
                mode = "FIELD" if "CONTACT" in modes else "CONTACT"
                run.update(stage="WAIT_G1", status="WAITING_DATA",
                           pending_approval_id=_create_proposal(db, order, run, cases, mode, session))
                events.append(event("draft_recovery", "WAIT_G1", f"{len(cases)} kasus menunggu izin G1.",
                                    "MANAGER", started))
    for plan in result["plans"]:
        plan["id"] = str(ObjectId())
    db.plans.insert_one({**scope, "run_id": run["_id"], "snapshot_id": snapshot["_id"],
                         "result": result, "created_at": utc_now()}, session=session)
    db.runs.insert_one(run, session=session)
    db.orders.update_one(order_scope(order, order["_id"]), {"$set": {"latest_run_id": run["_id"],
                         "status": run["status"], "updated_at": utc_now(),
                         "baseline_snapshot_id": order.get("baseline_snapshot_id", snapshot["_id"])}}, session=session)
    append_events(db, order, events, session, run["_id"])
    return _view_run(db, run, session)


@router.post("/orders/{order_id}/runs", response_model=RunView)
def run_order(order_id: str, body: RunInput, request: Request, user: Manager, key: IdempotencyKey,
              db=Depends(database)):
    identifier = object_id(order_id)
    field_id = object_id(body.field_user_id) if body.field_user_id is not None else None

    def run(session):
        order = get_order(db, user, identifier, session)
        if order["version"] != body.order_version or order["status"] in ("ALLOCATED", "PUBLISHED"):
            raise failure(409, "STALE_ORDER", "Muat ulang pesanan sebelum menjalankan agen.")
        if field_id is not None:
            _field_user(db, user["coop_id"], field_id, session)
        stock = current_stock(db, order, request.app.state.settings.demo_mode, session)
        previous = _latest_run(db, order, session)
        if previous:
            snapshot = db.snapshots.find_one({"_id": previous["snapshot_id"], **_run_scope(order)}, session=session)
            if (snapshot and snapshot["fingerprint"] == stock["fingerprint"]
                    and previous["solver_status"] != "UNKNOWN"):
                if field_id is not None and previous.get("field_user_id") != field_id:
                    if previous.get("task_list_id"):
                        raise failure(409, "TASK_ALREADY_ASSIGNED", "Daftar tugas sudah disetujui.")
                    db.runs.update_one({**_run_scope(order), "_id": previous["_id"]},
                                       {"$set": {"field_user_id": field_id}, "$inc": {"version": 1}}, session=session)
                return _view_run(db, previous, session)
        return _save_run(db, order, stock, field_id or (previous or {}).get("field_user_id"), session)

    return idempotent_write(db, user, f"POST /v1/orders/{identifier}/runs", key,
                            fingerprint(body.model_dump()), run)


@router.get("/orders/{order_id}/runs", response_model=RunView)
def read_run(order_id: str, user: Manager, db=Depends(database)):
    order = get_order(db, user, object_id(order_id))
    run = _latest_run(db, order)
    if not run:
        raise failure(404, "RUN_NOT_FOUND", "Pemeriksaan pesanan belum dijalankan.")
    return _view_run(db, run)


@router.get("/orders/{order_id}/events", response_model=list[ToolEvent])
def read_events(order_id: str, user: Manager, db=Depends(database),
                after_seq: Annotated[int, Query(ge=0)] = 0, limit: Annotated[int, Query(ge=1, le=200)] = 100):
    order = get_order(db, user, object_id(order_id))
    return list(db.tool_events.find({"coop_id": user["coop_id"], "order_id": order["_id"],
                                     "seq": {"$gt": after_seq}}).sort("seq", 1).limit(limit))


@router.get("/orders/{order_id}/plans", response_model=PlanResult)
def read_plans(order_id: str, request: Request, user: Manager, db=Depends(database)):
    order = get_order(db, user, object_id(order_id))
    run = _latest_run(db, order)
    if not run:
        raise failure(404, "RUN_NOT_FOUND", "Jalankan pemeriksaan pesanan lebih dahulu.")
    saved = db.snapshots.find_one({"_id": run["snapshot_id"], **_run_scope(order)})
    if not saved or saved["fingerprint"] != current_stock(db, order, request.app.state.settings.demo_mode)["fingerprint"]:
        raise failure(409, "STALE_PLAN", "Stok atau bukti berubah. Jalankan pemeriksaan ulang.")
    plan = db.plans.find_one({"run_id": run["_id"], **_run_scope(order)})
    if not plan:
        raise failure(404, "PLAN_NOT_FOUND", "Hasil perencanaan belum tersedia.")
    return plan["result"]


@router.post("/approvals/{approval_id}/decision", response_model=RunView)
def decide_g1(approval_id: str, body: G1Decision, request: Request, user: Manager, key: IdempotencyKey,
              db=Depends(database)):
    identifier = object_id(approval_id)
    signature = fingerprint(body.model_dump())

    def decide(session):
        approval = db.approvals.find_one({"_id": identifier, "coop_id": user["coop_id"]}, session=session)
        if not approval:
            raise failure(404, "APPROVAL_NOT_FOUND", "Persetujuan tidak ditemukan.")
        order = get_order(db, user, approval["order_id"], session)
        proposal = approval["proposal"]
        if (order["version"] != body.order_version or approval["order_version"] != body.order_version
                or body.subject_id != proposal["subject_id"] or body.revision != proposal["revision"]
                or body.order_id not in (None, str(order["_id"]))):
            raise failure(409, "STALE_APPROVAL", "Subjek, revisi, atau versi persetujuan berubah.")
        if approval.get("decision_fingerprint") == signature:
            return approval["decision_result"]
        run = _latest_run(db, order, session)
        if (approval["status"] != "PENDING" or not run or run.get("pending_approval_id") != identifier):
            raise failure(409, "STALE_APPROVAL", "Persetujuan G1 sudah tidak aktif.")
        stock_fence(db, user["coop_id"], session)
        previous = db.snapshots.find_one({"_id": run["snapshot_id"], **_run_scope(order)}, session=session)
        if previous["fingerprint"] != current_stock(db, order, request.app.state.settings.demo_mode, session)["fingerprint"]:
            raise failure(409, "STALE_PLAN", "Stok atau bukti berubah. Jalankan pemeriksaan ulang sebelum G1.")

        started = perf_counter()
        updates = {"pending_approval_id": None, "stage": "BLOCKED", "status": "BLOCKED"}
        events = []
        if body.decision == "APPROVE":
            field = proposal["mode"] == "FIELD"
            assignee = _field_user(db, user["coop_id"], run.get("field_user_id"), session) if field else None
            task_type = "FIELD_TASK" if field else "SIMULATED_CONTACT_BATCH"
            task_id = db.task_lists.insert_one({**_run_scope(order), "approval_id": identifier,
                "type": task_type, "assignee_id": assignee, "created_at": utc_now(), "version": 1,
                "items": [{**case, "_id": ObjectId(), "lot_ids": [ObjectId(lot_id) for lot_id in case["lot_ids"]]}
                          for case in proposal["cases"]]}, session=session).inserted_id
            updates.update(stage="WAITING_REPLIES", status="WAITING_DATA", task_list_id=task_id)
            events.append(event(task_type, "OK", f"{len(proposal['cases'])} kasus disimpan.", "WAITING_REPLIES", started))
        elif proposal["mode"] == "CONTACT":
            pending_id = _create_proposal(db, order, run, proposal["cases"], "FIELD", session)
            updates.update(stage="WAIT_G1", status="WAITING_DATA", pending_approval_id=pending_id)
            events.append(event("draft_recovery", "WAIT_G1", "Usulan petugas memerlukan izin baru.", "MANAGER", started))
        events.insert(0, event("G1", body.decision, "Keputusan pengurus dicatat.", updates["stage"], started))
        db.runs.update_one({"_id": run["_id"], **_run_scope(order)},
                           {"$set": updates, "$inc": {"version": 1}}, session=session)
        db.orders.update_one(order_scope(user, order["_id"]),
                             {"$set": {"status": updates["status"], "updated_at": utc_now()}}, session=session)
        audit(db, user, order, "G1", identifier, session, decision=body.decision, reason=body.reason)
        append_events(db, order, events, session, run["_id"])
        response = _view_run(db, {**run, **updates}, session)
        db.approvals.update_one({"_id": identifier, **_run_scope(order)}, {"$set": {
            "status": "APPROVED" if body.decision == "APPROVE" else "REJECTED", "decision_fingerprint": signature,
            "decision_result": response, "decided_by": user["_id"], "decided_at": utc_now(), "reason": body.reason},
            "$inc": {"version": 1}}, session=session)
        return response

    return idempotent_write(db, user, f"POST /v1/approvals/{identifier}/decision", key, signature, decide)

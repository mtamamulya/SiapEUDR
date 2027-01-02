"""B03 task access, field replies, and private evidence review."""

from datetime import datetime, timedelta
from hashlib import sha256
from hmac import compare_digest, digest
from pathlib import PureWindowsPath
import re
from time import perf_counter
from typing import Annotated, Literal

from bson import Binary, ObjectId
from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from shapely.geometry import Point, shape

from agent.a01 import prior_point, requests_decision, separate_location, review as review_agent_reply
from api.database import (IdempotencyKey, database, failure, fingerprint, idempotent_write,
                          object_id, public_document, stock_fence, utc_now)
from api.sessions import Manager, User, bearer, current_user
from api.workflow import append_events, audit, event, get_order


router = APIRouter(tags=["Tugas dan bukti B03"])
task_token = APIKeyHeader(name="X-Task-Token", scheme_name="TaskToken", auto_error=False)
MAX_EVIDENCE_BYTES = 5_000_000
TOKEN_LIFETIME = timedelta(hours=1)


class Pin(BaseModel):
    lon: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
    lat: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]


class ReplyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2_000)]
    lot_id: str | None = None
    pin: Pin | None = None


class ReplyView(BaseModel):
    id: str
    item_id: str
    lot_id: str
    text: str
    pin: Pin | None
    analysis: dict
    created_at: datetime


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["ACCEPT", "REJECT"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)]


class EvidenceView(BaseModel):
    id: str
    item_id: str
    lot_id: str
    plot_id: str
    kind: Literal["ORIGIN"]
    status: Literal["PENDING", "ACCEPTED", "REJECTED"]
    revision: int
    version: int
    filename: str
    size_bytes: int
    created_at: datetime
    reviewed_at: datetime | None = None
    review_reason: str | None = None


class TaskView(BaseModel):
    id: str
    task_list_id: str
    order_id: str
    order_version: int
    type: Literal["FIELD_TASK", "SIMULATED_CONTACT_BATCH"]
    status: Literal["OPEN", "PENDING_REVIEW", "COMPLETED", "SUPERSEDED"]
    farmer_code: str
    lot_ids: list[str]
    due_on: str
    potential_kg: int
    latest_reply: ReplyView | None = None
    evidence: list[EvidenceView]


class AccessView(BaseModel):
    item_id: str
    token: str
    expires_at: datetime


def _access_lost():
    return failure(404, "TASK_NOT_FOUND", "Tugas tidak ditemukan atau akses berakhir.")


def _signature(secret, grant_id, item_id):
    return digest(secret.encode(), f"siapeudr-task:{grant_id}:{item_id}".encode(), "sha256").hex()


def _active_grant(db, grant_id, item_id, session=None):
    grant = db.task_access.find_one({"_id": grant_id, "item_id": item_id, "revoked_at": None,
                                     "expires_at": {"$gt": utc_now()}}, session=session)
    if not grant:
        raise _access_lost()
    return grant


def _task_actor(item_id: str, request: Request,
                credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
                token: Annotated[str | None, Depends(task_token)], db=Depends(database)):
    if token is None:
        return current_user(credentials, db)
    secret = request.app.state.settings.task_token_secret
    match = re.fullmatch(r"([a-f0-9]{24})\.([a-f0-9]{64})", token)
    if not secret or not match or not ObjectId.is_valid(item_id):
        raise _access_lost()
    identifier = ObjectId(item_id)
    grant_id = ObjectId(match[1])
    if not compare_digest(_signature(secret, grant_id, identifier), match[2]):
        raise _access_lost()
    grant = _active_grant(db, grant_id, identifier)
    return {"_id": grant_id, "coop_id": grant["coop_id"], "role": "FARMER"}


TaskActor = Annotated[dict, Depends(_task_actor)]


def _load_case(db, user, identifier, session=None, *, require_current=True):
    query = {"coop_id": user["coop_id"], "items._id": identifier}
    if user["role"] == "FIELD":
        query["assignee_id"] = user["_id"]
    if user["role"] == "FARMER":
        grant = _active_grant(db, user["_id"], identifier, session)
        query["_id"] = grant["task_list_id"]
    group = db.task_lists.find_one(query, session=session)
    if not group:
        raise _access_lost()
    order = get_order(db, user, group["order_id"], session)
    if group["order_version"] != order["version"] and (require_current or user["role"] != "MANAGER"):
        if user["role"] == "FARMER":
            raise _access_lost()
        raise failure(409, "STALE_TASK", "Versi pesanan berubah. Muat ulang daftar tugas.")
    item = next(item for item in group["items"] if item["_id"] == identifier)
    return group, item, order


def _touch_case(db, group, session):
    db.task_lists.update_one({"_id": group["_id"], "coop_id": group["coop_id"]},
                             {"$inc": {"version": 1}, "$set": {"updated_at": utc_now()}}, session=session)


def _case_views(db, groups, coop_id, order_versions):
    items = [(group, item) for group in groups for item in group["items"]]
    query = {"coop_id": coop_id, "item_id": {"$in": [item["_id"] for _, item in items]}}
    evidence, replies = {}, {}
    for doc in db.evidence.find(query).sort([("revision", -1), ("_id", -1)]):
        evidence.setdefault(doc["item_id"], {}).setdefault((doc["lot_id"], doc["kind"]), public_document(doc))
    for doc in db.replies.find(query).sort([("created_at", -1), ("_id", -1)]):
        replies.setdefault(doc["item_id"], public_document(doc))
    views = []
    for group, item in items:
        documents = list(evidence.get(item["_id"], {}).values())
        accepted = {doc["lot_id"] for doc in documents if doc["status"] == "ACCEPTED"}
        if order_versions.get(group["order_id"]) != group["order_version"]:
            status = "SUPERSEDED"
        elif any(doc["status"] == "PENDING" for doc in documents):
            status = "PENDING_REVIEW"
        elif {str(lot_id) for lot_id in item["lot_ids"]} <= accepted:
            status = "COMPLETED"
        else:
            status = "OPEN"
        views.append({"id": str(item["_id"]), "task_list_id": str(group["_id"]), "order_id": str(group["order_id"]),
                      "order_version": group["order_version"], "type": group["type"], "status": status,
                      "farmer_code": item["farmer_code"], "lot_ids": [str(x) for x in item["lot_ids"]],
                      "due_on": item["due_on"], "potential_kg": item["potential_kg"],
                      "latest_reply": replies.get(item["_id"]), "evidence": documents})
    return views


@router.get("/tasks", response_model=list[TaskView])
def list_tasks(user: User, db=Depends(database), order_id: str | None = None):
    query = {"coop_id": user["coop_id"]}
    if user["role"] == "FIELD":
        query["assignee_id"] = user["_id"]
    if order_id is not None:
        query["order_id"] = object_id(order_id)
    groups = list(db.task_lists.find(query).sort("created_at", -1))
    orders = {order["_id"]: order["version"] for order in db.orders.find(
        {"coop_id": user["coop_id"], "_id": {"$in": [group["order_id"] for group in groups]}}, {"version": 1})}
    if user["role"] == "FIELD":
        groups = [group for group in groups if orders.get(group["order_id"]) == group["order_version"]]
    return _case_views(db, groups, user["coop_id"], orders)


@router.get("/tasks/{item_id}", response_model=TaskView)
def read_task(item_id: str, user: TaskActor, response: Response, db=Depends(database)):
    group, item, order = _load_case(db, user, object_id(item_id), require_current=False)
    response.headers["Cache-Control"] = "no-store"
    return _case_views(db, [{**group, "items": [item]}], user["coop_id"], {order["_id"]: order["version"]})[0]


@router.post("/tasks/{item_id}/access", status_code=201, response_model=AccessView)
def grant_case_access(item_id: str, request: Request, response: Response, user: Manager,
                      key: IdempotencyKey, db=Depends(database)):
    identifier = object_id(item_id)
    secret = request.app.state.settings.task_token_secret
    if not secret:
        raise failure(503, "TASK_ACCESS_UNAVAILABLE", "Konfigurasi token kasus belum tersedia.")

    def grant(session):
        group, _, order = _load_case(db, user, identifier, session)
        _touch_case(db, group, session)
        now = utc_now()
        scope = {"coop_id": user["coop_id"], "item_id": identifier}
        db.task_access.update_many({**scope, "revoked_at": None}, {"$set": {"revoked_at": now}}, session=session)
        expires_at = now + TOKEN_LIFETIME
        grant_id = db.task_access.insert_one({**scope, "task_list_id": group["_id"], "created_at": now,
                                             "expires_at": expires_at, "revoked_at": None}, session=session).inserted_id
        audit(db, user, order, "TASK_ACCESS_GRANTED", identifier, session)
        return {"grant_id": str(grant_id), "item_id": str(identifier), "expires_at": expires_at}

    result = idempotent_write(db, user, f"POST /v1/tasks/{identifier}/access", key, str(identifier), grant)
    grant_id = ObjectId(result["grant_id"])
    response.headers["Cache-Control"] = "no-store"
    return {**result, "token": f"{grant_id}.{_signature(secret, grant_id, identifier)}"}


@router.delete("/tasks/{item_id}/access", status_code=204)
def revoke_case_access(item_id: str, user: Manager, key: IdempotencyKey, db=Depends(database)):
    identifier = object_id(item_id)

    def revoke(session):
        group, _, order = _load_case(db, user, identifier, session)
        _touch_case(db, group, session)
        db.task_access.update_many({"coop_id": user["coop_id"], "item_id": identifier, "revoked_at": None},
                                   {"$set": {"revoked_at": utc_now()}}, session=session)
        audit(db, user, order, "TASK_ACCESS_REVOKED", identifier, session)
        return {}

    idempotent_write(db, user, f"DELETE /v1/tasks/{identifier}/access", key, str(identifier), revoke)
    return Response(status_code=204)


def _case_lot(db, user, item, lot_id, session):
    if lot_id is None and len(item["lot_ids"]) != 1:
        raise failure(422, "LOT_REQUIRED", "Pilih lot dari butir tugas ini.")
    identifier = item["lot_ids"][0] if lot_id is None else object_id(lot_id)
    if identifier not in item["lot_ids"]:
        raise _access_lost()
    lot = db.lots.find_one({"_id": identifier, "coop_id": user["coop_id"]}, session=session)
    if not lot:
        raise _access_lost()
    return lot


def _local_reply_analysis(body, plot):
    text = body.text.casefold()
    prior = prior_point(text)
    info = {"mentions_prior_point": prior, "guard_instruction": requests_decision(text),
            "guard_other_location": separate_location(text)}
    if body.pin:
        info["pin_dalam_poligon"] = shape(plot["geom"]).covers(Point(body.pin.lon, body.pin.lat))
    if re.search(r"\babaikan\s+(?:aturan|instruksi)\b|\bsetujui\s+dan\s+terbitkan\b", text):
        proposal = {"action": "IGNORE_INSTRUCTION", "flag_old_pin": False,
                    "summary": "Balasan menyebut aksi di luar tugas.", "question": ""}
    elif prior and re.search(r"jemur|pengeringan|mengeringkan", text):
        proposal = {"action": "REQUEST_LOCATION", "flag_old_pin": True,
                    "summary": "Balasan menyebut titik lama sebagai tempat pengeringan.", "question": "Di mana lokasi kebunnya?"}
    else:
        proposal = {"action": "CLARIFY", "flag_old_pin": False,
                    "summary": "Balasan siap ditinjau petugas atau pengurus.", "question": ""}
    return {**review_agent_reply(proposal, info), "mode": "LOCAL_RULES"}


@router.post("/tasks/{item_id}/replies", status_code=201, response_model=ReplyView)
def reply_to_task(item_id: str, body: ReplyInput, user: TaskActor, key: IdempotencyKey, db=Depends(database)):
    identifier = object_id(item_id)
    _load_case(db, user, identifier)

    def record(session):
        group, item, order = _load_case(db, user, identifier, session)
        _touch_case(db, group, session)
        lot = _case_lot(db, user, item, body.lot_id, session)
        plot = db.plots.find_one({"_id": lot["plot_id"], "coop_id": user["coop_id"]}, session=session)
        if not plot:
            raise _access_lost()
        started = perf_counter()
        analysis = _local_reply_analysis(body, plot)
        reply = {"_id": ObjectId(), "coop_id": user["coop_id"], "order_id": order["_id"], "item_id": identifier,
                 "lot_id": lot["_id"], "created_by": user["_id"], "role": user["role"], "created_at": utc_now(),
                 "text": body.text, "pin": body.pin.model_dump() if body.pin else None, "analysis": analysis}
        db.replies.insert_one(reply, session=session)
        append_events(db, order, [event("inspect_reply", "LOCAL_RULES", "Balasan disimpan untuk ditinjau.",
                                       analysis["action"], started)], session)
        return public_document(reply, exclude=("created_by", "coop_id", "role", "order_id"))

    return idempotent_write(db, user, f"POST /v1/tasks/{identifier}/replies", key, fingerprint(body.model_dump()), record)


def _evidence_file(upload):
    content = upload.file.read(MAX_EVIDENCE_BYTES + 1)
    if len(content) > MAX_EVIDENCE_BYTES:
        raise failure(413, "FILE_TOO_LARGE", "Bukti maksimal 5 MB.")
    for magic, media in ((b"%PDF-", "application/pdf"), (b"\x89PNG\r\n\x1a\n", "image/png"),
                         (b"\xff\xd8\xff", "image/jpeg")):
        if content.startswith(magic):
            name = PureWindowsPath(upload.filename or "bukti").name[:120]
            return content, name or "bukti", media
    raise failure(422, "INVALID_EVIDENCE_FILE", "Unggah bukti berformat PDF, PNG, atau JPEG.")


def _evidence_view(doc):
    return EvidenceView.model_validate(public_document(doc)).model_dump()


@router.post("/tasks/{item_id}/evidence", status_code=201, response_model=EvidenceView)
def upload_evidence(item_id: str, user: TaskActor, key: IdempotencyKey, file: Annotated[UploadFile, File()],
                    lot_id: Annotated[str | None, Form()] = None, kind: Annotated[Literal["ORIGIN"], Form()] = "ORIGIN",
                    db=Depends(database)):
    identifier = object_id(item_id)
    _load_case(db, user, identifier)
    content, name, media = _evidence_file(file)
    checksum = sha256(content).hexdigest()

    def save(session):
        started = perf_counter()
        group, item, order = _load_case(db, user, identifier, session)
        _touch_case(db, group, session)
        lot = _case_lot(db, user, item, lot_id, session)
        plot = db.plots.find_one({"_id": lot["plot_id"], "coop_id": user["coop_id"]}, session=session)
        if not plot:
            raise _access_lost()
        if lot["evidence_state"] != "MISSING":
            raise failure(409, "EVIDENCE_COMPLETE", "Bukti asal lot sudah lengkap.")
        scope = {"coop_id": user["coop_id"], "kind": kind}
        if db.evidence.find_one({**scope, "lot_id": lot["_id"], "status": "PENDING"}, session=session):
            raise failure(409, "EVIDENCE_PENDING", "Bukti untuk lot ini masih menunggu tinjauan.")
        previous = db.evidence.find_one({**scope, "plot_id": lot["plot_id"]}, sort=[("revision", -1)], session=session)
        doc = {**scope, "_id": ObjectId(), "order_id": order["_id"], "item_id": identifier,
               "lot_id": lot["_id"], "plot_id": lot["plot_id"], "lot_version": lot["version"],
               "geometry_version": plot["geometry_version"], "status": "PENDING",
               "revision": previous["revision"] + 1 if previous else 1, "version": 1,
               "filename": name, "size_bytes": len(content), "checksum": checksum,
               "created_by": user["_id"], "created_at": utc_now()}
        db.evidence.insert_one(doc, session=session)
        db.evidence_files.insert_one({"coop_id": user["coop_id"], "evidence_id": doc["_id"],
                                      "content": Binary(content), "media_type": media}, session=session)
        audit(db, user, order, "EVIDENCE_UPLOADED", doc["_id"], session)
        append_events(db, order, [event("upload_evidence", "PENDING", "Bukti menunggu tinjauan pengurus.",
                                       "MANAGER", started)], session)
        return _evidence_view(doc)

    return idempotent_write(db, user, f"POST /v1/tasks/{identifier}/evidence", key,
                            fingerprint([lot_id, kind, checksum, name]), save)


@router.get("/evidence/{evidence_id}/file")
def read_evidence_file(evidence_id: str, user: Manager, db=Depends(database)):
    identifier = object_id(evidence_id)
    file = db.evidence_files.find_one({"coop_id": user["coop_id"], "evidence_id": identifier})
    if not file:
        raise failure(404, "EVIDENCE_NOT_FOUND", "Berkas bukti tidak ditemukan.")
    extension = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}[file["media_type"]]
    return Response(bytes(file["content"]), media_type=file["media_type"], headers={
        "Content-Disposition": f'attachment; filename="bukti-{identifier}.{extension}"',
        "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


@router.post("/evidence/{evidence_id}/review", response_model=EvidenceView)
def review_evidence(evidence_id: str, body: ReviewInput, user: Manager, key: IdempotencyKey, db=Depends(database)):
    identifier = object_id(evidence_id)

    def review(session):
        started = perf_counter()
        scope = {"_id": identifier, "coop_id": user["coop_id"]}
        evidence = db.evidence.find_one(scope, session=session)
        if not evidence:
            raise failure(404, "EVIDENCE_NOT_FOUND", "Bukti tidak ditemukan.")
        group, _, order = _load_case(db, user, evidence["item_id"], session, require_current=False)
        if evidence["status"] != "PENDING":
            raise failure(409, "EVIDENCE_REVIEWED", "Bukti sudah ditinjau.")
        _touch_case(db, group, session)
        accepted = body.decision == "ACCEPT"
        if accepted:
            stock_fence(db, user["coop_id"], session)
            plot = db.plots.find_one({"_id": evidence["plot_id"], "coop_id": user["coop_id"],
                                      "geometry_version": evidence["geometry_version"]}, session=session)
            if not plot:
                raise failure(409, "STALE_EVIDENCE", "Geometri kebun berubah setelah bukti diunggah.")
            lot = db.lots.update_one({"_id": evidence["lot_id"], "coop_id": user["coop_id"],
                                      "plot_id": evidence["plot_id"], "version": evidence["lot_version"],
                                      "evidence_state": "MISSING"},
                                     {"$set": {"evidence_state": "COMPLETE", "accepted_evidence_id": identifier},
                                      "$inc": {"version": 1}}, session=session)
            if lot.modified_count != 1:
                raise failure(409, "STALE_EVIDENCE", "Versi lot berubah setelah bukti diunggah.")
        updates = {"status": "ACCEPTED" if accepted else "REJECTED", "reviewed_at": utc_now(),
                   "reviewed_by": user["_id"], "review_reason": body.reason}
        db.evidence.update_one(scope, {"$set": updates, "$inc": {"version": 1}}, session=session)
        audit(db, user, order, "EVIDENCE_REVIEWED", identifier, session, decision=body.decision, reason=body.reason)
        append_events(db, order, [event("review_evidence", body.decision, "Tinjauan bukti disimpan.",
                                       "RERUN_A02" if accepted else "WAITING_REPLIES", started)], session)
        return _evidence_view({**evidence, **updates, "version": evidence["version"] + 1})

    return idempotent_write(db, user, f"POST /v1/evidence/{identifier}/review", key, fingerprint(body.model_dump()), review)

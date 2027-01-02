"""Cooperative-scoped order drafts and optimistic revisions."""

from datetime import date, datetime
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, Header, Query, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, model_validator

from api.database import (IdempotencyKey, database, failure, fingerprint, idempotent_write,
                          object_id, public_document, utc_now)
from api.sessions import Manager


router = APIRouter(tags=["Pesanan"])
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
Positive = Annotated[int, Field(gt=0, le=2**53 - 1)]


class OrderDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    buyer_alias: Label
    country: Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
    commodity: Label
    grade: Label
    target_kg: Positive
    budget_idr: Positive
    start_on: date
    due_on: date
    priority: Literal["FAST", "BALANCED", "INCLUSIVE"]

    @model_validator(mode="after")
    def validate_deadline(self):
        if self.due_on < self.start_on:
            raise ValueError("Tenggat harus pada atau setelah tanggal awal.")
        return self


class OrderView(OrderDraft):
    model_config = ConfigDict(extra="ignore")

    id: str
    coop_id: str
    status: Literal["DRAFT", "CHECKING", "WAITING_DATA", "READY", "ALLOCATED", "PUBLISHED", "BLOCKED"]
    version: int
    created_at: datetime
    updated_at: datetime


def _lookup(db, query, session=None):
    order = db.orders.find_one(query, session=session)
    if not order:
        raise failure(404, "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
    return order


def _version_header(response, order):
    response.headers["ETag"] = f'"{order["version"]}"'
    return order


@router.post("/orders", status_code=201, response_model=OrderView)
def create_order(data: OrderDraft, user: Manager, key: IdempotencyKey, response: Response, db=Depends(database)):
    draft = data.model_dump(mode="json")
    identifier = ObjectId()

    def create(session):
        now = utc_now()
        order = {**draft, "_id": identifier, "coop_id": user["coop_id"], "status": "DRAFT",
                 "version": 1, "created_at": now, "updated_at": now}
        db.orders.insert_one(order, session=session)
        return public_document(order)

    order = idempotent_write(db, user, "POST /v1/orders", key, fingerprint(draft), create)
    return _version_header(response, order)


@router.get("/orders", response_model=list[OrderView])
def list_orders(user: Manager, db=Depends(database), offset: Annotated[int, Query(ge=0)] = 0,
                limit: Annotated[int, Query(ge=1, le=100)] = 50):
    cursor = db.orders.find({"coop_id": user["coop_id"]}).sort([("created_at", -1), ("_id", -1)])
    return [public_document(order) for order in cursor.skip(offset).limit(limit)]


@router.get("/orders/{order_id}", response_model=OrderView)
def read_order(order_id: str, user: Manager, response: Response, db=Depends(database)):
    order = _lookup(db, {"_id": object_id(order_id), "coop_id": user["coop_id"]})
    return _version_header(response, public_document(order))


@router.patch("/orders/{order_id}", response_model=OrderView)
def revise_order(order_id: str, changes: dict, user: Manager, key: IdempotencyKey, response: Response,
                 if_match: Annotated[str, Header(alias="If-Match", pattern=r'^"[1-9][0-9]{0,17}"$')],
                 db=Depends(database)):
    identifier = object_id(order_id)
    version = int(if_match[1:-1])
    if not changes or not changes.keys() <= OrderDraft.model_fields.keys():
        raise failure(422, "INVALID_ORDER", "Isi perubahan dengan kolom draf pesanan.")
    try:
        signature = fingerprint({"changes": changes, "version": version})
    except ValueError:
        raise failure(422, "INVALID_ORDER", "Masukan revisi harus berupa JSON yang valid.") from None

    def revise(session):
        query = {"_id": identifier, "coop_id": user["coop_id"]}
        current = _lookup(db, query, session)
        if current["version"] != version or current["status"] in ("ALLOCATED", "PUBLISHED"):
            raise failure(409, "STALE_ORDER", "Versi pesanan berubah. Muat ulang sebelum merevisi.")
        fields = {key: current[key] for key in OrderDraft.model_fields}
        try:
            draft = OrderDraft.model_validate({**fields, **changes}).model_dump(mode="json")
        except ValidationError as error:
            raise failure(422, "INVALID_ORDER", "Periksa masukan revisi pesanan.",
                          errors=error.errors(include_context=False, include_input=False, include_url=False)) from None
        order = db.orders.find_one_and_update({**query, "version": version, "status": current["status"]},
                                              {"$set": {**draft, "status": "DRAFT", "updated_at": utc_now()},
                                               "$unset": {"latest_run_id": "", "pending_approval_id": ""},
                                               "$inc": {"version": 1}},
                                              return_document=True, session=session)
        if not order:
            raise failure(409, "STALE_ORDER", "Versi pesanan berubah. Muat ulang sebelum merevisi.")
        return public_document(order)

    result = idempotent_write(db, user, f"PATCH /v1/orders/{identifier}", key, signature, revise)
    return _version_header(response, result)

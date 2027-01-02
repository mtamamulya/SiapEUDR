"""MongoDB configuration, indexes, and idempotent write transactions."""

from dataclasses import dataclass, field
from datetime import UTC, datetime
from hashlib import sha256
import json
import os
from pathlib import Path
from typing import Annotated

from bson import ObjectId
from fastapi import Header, HTTPException, Request
from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError
from pymongo.read_concern import ReadConcern
from pymongo.write_concern import WriteConcern


DEMO_DATA = Path(__file__).resolve().parents[1] / "data"
IdempotencyKey = Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=128,
                                     pattern=r"^[!-~]+$")]


@dataclass(frozen=True)
class Settings:
    mongo_uri: str
    database_name: str = "siapeudr"
    demo_mode: bool = False
    raster_dir: Path = DEMO_DATA
    task_token_secret: str | None = field(default=None, repr=False)

    @classmethod
    def from_env(cls):
        uri = os.environ.get("SIAPEUDR_MONGO_URI")
        if not uri:
            raise RuntimeError("Tetapkan SIAPEUDR_MONGO_URI untuk instance MongoDB SiapEUDR.")
        secret = os.environ.get("SIAPEUDR_TASK_TOKEN_SECRET") or None
        if secret is not None and len(secret) < 32:
            raise RuntimeError("SIAPEUDR_TASK_TOKEN_SECRET harus memiliki minimal 32 karakter.")
        return cls(uri, os.environ.get("SIAPEUDR_DB_NAME", "siapeudr"),
                   os.environ.get("SIAPEUDR_DEMO_MODE") == "1", task_token_secret=secret)


def open_client(settings):
    return MongoClient(settings.mongo_uri, tz_aware=True, serverSelectionTimeoutMS=5_000)


def initialize_database(db):
    if not db.client.admin.command("hello").get("setName"):
        raise RuntimeError("SiapEUDR memerlukan MongoDB replica set untuk transaksi.")
    db.coops.create_index("code", unique=True)
    db.users.create_index([("coop_id", 1), ("username", 1)], unique=True)
    db.sessions.create_index("token_digest", unique=True)
    db.sessions.create_index("expires_at", expireAfterSeconds=0)
    db.farmers.create_index([("coop_id", 1), ("farmer_code", 1)], unique=True)
    db.plots.create_index([("coop_id", 1), ("plot_code", 1)], unique=True)
    db.plots.create_index([("geom", "2dsphere")])
    db.lots.create_index([("coop_id", 1), ("lot_code", 1)], unique=True)
    db.geo_checks.create_index([("coop_id", 1), ("plot_id", 1),
                                ("geometry_version", 1), ("layer_version", 1)], unique=True)
    db.harvest_history.create_index([("coop_id", 1), ("plot_id", 1), ("season", 1)], unique=True)
    db.orders.create_index([("coop_id", 1), ("created_at", -1), ("_id", -1)])
    db.imports.create_index([("coop_id", 1), ("created_at", -1)])
    db.request_keys.create_index([("coop_id", 1), ("user_id", 1), ("route", 1), ("key", 1)], unique=True)
    db.runs.create_index([("coop_id", 1), ("order_id", 1), ("created_at", -1)])
    db.snapshots.create_index([("coop_id", 1), ("order_id", 1), ("fingerprint", 1)], unique=True)
    db.plans.create_index([("coop_id", 1), ("order_id", 1), ("run_id", 1)], unique=True)
    db.tool_events.create_index([("coop_id", 1), ("order_id", 1), ("seq", 1)], unique=True)
    db.approvals.create_index([("coop_id", 1), ("order_id", 1), ("subject_id", 1)], unique=True)
    db.task_lists.create_index([("coop_id", 1), ("order_id", 1), ("order_version", 1)], unique=True)
    db.task_lists.create_index("items._id", unique=True)
    db.task_lists.create_index([("coop_id", 1), ("assignee_id", 1), ("created_at", -1)])
    db.task_access.create_index("expires_at", expireAfterSeconds=0)
    db.task_access.create_index([("coop_id", 1), ("item_id", 1), ("revoked_at", 1)])
    db.replies.create_index([("coop_id", 1), ("item_id", 1), ("created_at", -1)])
    db.evidence.create_index([("coop_id", 1), ("plot_id", 1), ("kind", 1), ("revision", 1)], unique=True)
    db.evidence.create_index([("coop_id", 1), ("lot_id", 1), ("kind", 1)], unique=True,
                             partialFilterExpression={"status": "PENDING"})
    db.evidence.create_index([("coop_id", 1), ("item_id", 1), ("created_at", -1)])
    db.evidence_files.create_index([("coop_id", 1), ("evidence_id", 1)], unique=True)
    db.audit_events.create_index([("coop_id", 1), ("order_id", 1), ("created_at", 1)])


def database(request: Request):
    return request.app.state.database


def utc_now():
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1_000 * 1_000)


def failure(status_code, code, message, **details):
    return HTTPException(status_code, detail={"code": code, "message": message, **details})


def object_id(value):
    if not ObjectId.is_valid(value):
        raise failure(422, "INVALID_ID", "ID harus berupa ObjectId yang valid.")
    return ObjectId(value)


def public_document(document, exclude=()):
    return {"id" if key == "_id" else key: str(value) if isinstance(value, ObjectId) else value
            for key, value in document.items() if key not in exclude}


def fingerprint(value):
    normalized = json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return sha256(normalized.encode("utf-8")).hexdigest()


def stock_fence(db, coop_id, session):
    """Serialize stock changes with G1's final snapshot check per cooperative."""
    db.coops.update_one({"_id": coop_id}, {"$inc": {"stock_fence": 1}}, session=session)


def idempotent_write(db, user, route, key, payload_fingerprint, action):
    query = {"coop_id": user["coop_id"], "user_id": user["_id"], "route": route, "key": key}

    def replay(record):
        if record["fingerprint"] != payload_fingerprint:
            raise failure(409, "IDEMPOTENCY_CONFLICT", "Kunci sudah dipakai untuk masukan berbeda.")
        return record["result"]

    def transact(session):
        record = db.request_keys.find_one(query, session=session)
        if record:
            return replay(record)
        result = action(session)
        db.request_keys.insert_one({**query, "fingerprint": payload_fingerprint,
                                    "result": result, "created_at": utc_now()}, session=session)
        return result

    try:
        with db.client.start_session() as session:
            return session.with_transaction(transact, read_concern=ReadConcern("snapshot"),
                                            write_concern=WriteConcern("majority"))
    except DuplicateKeyError:
        record = db.request_keys.find_one(query)
        if record:
            return replay(record)
        raise failure(409, "WRITE_CONFLICT", "Data sudah berubah. Muat ulang lalu coba lagi.") from None

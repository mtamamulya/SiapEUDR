"""B02 stock imports, inventory and plot screening routes."""

from hashlib import sha256
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from pydantic import BaseModel

from api.database import (IdempotencyKey, database, failure, fingerprint, idempotent_write,
                          object_id, public_document, stock_fence, utc_now)
from api.sessions import Manager
from domain.stock_import import InvalidImport, MAX_BYTES, prepare_stock_import


router = APIRouter(tags=["Stok dan kebun"])
BUCKETS = ("ready", "missing", "held", "allocated")


class ImportPreview(BaseModel):
    id: str
    status: Literal["READY"]
    lot_count: int
    plot_count: int
    received_kg: int


class ImportCommit(BaseModel):
    id: str
    status: Literal["COMMITTED"]
    added_lots: int
    existing_lots: int
    added_kg: int


class LotView(BaseModel):
    id: str
    lot_code: str
    farmer_id: str
    farmer_code: str
    plot_id: str
    plot_code: str
    commodity: str
    grade: str
    kg: int
    price_idr_kg: int
    ready_on: str
    harvest_date: str
    age_at_ready_days: int
    physically_separate: bool | None
    active_allocation_id: str | None
    reserved_ref: str
    evidence_state: Literal["COMPLETE", "MISSING"]
    geo_status: Literal["CLEAR", "REVIEW", "UNKNOWN"]
    bucket: Literal["ready", "missing", "held", "allocated"]
    version: int


class Inventory(BaseModel):
    lot_count: int
    total_kg: int
    by_bucket_kg: dict[str, int]
    items: list[LotView]


def _read_upload(upload):
    data = upload.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise failure(413, "FILE_TOO_LARGE", f"Masing-masing berkas maksimal {MAX_BYTES} byte.")
    return data


def _rasters(settings):
    if not settings.demo_mode:
        raise failure(403, "DEMO_MODE_REQUIRED", "Impor sintetis tersedia di mode demo.")
    forest = settings.raster_dir / "simulasi-tutupan-2020.tif"
    loss = settings.raster_dir / "simulasi-tahun-hilang.tif"
    try:
        versions = {layer: sha256(path.read_bytes()).hexdigest()
                    for layer, path in (("forest_2020", forest), ("loss", loss))}
    except OSError:
        raise failure(503, "RASTERS_UNAVAILABLE", "Raster demo belum tersedia.") from None
    return forest, loss, versions


@router.post("/imports", status_code=201, response_model=ImportPreview)
def preview_import(request: Request, user: Manager, key: IdempotencyKey,
                   stock_csv: Annotated[UploadFile, File()], plots_geojson: Annotated[UploadFile, File()],
                   harvest_csv: Annotated[UploadFile | None, File()] = None, db=Depends(database)):
    forest, loss, versions = _rasters(request.app.state.settings)
    uploads = [_read_upload(stock_csv), _read_upload(plots_geojson),
               _read_upload(harvest_csv) if harvest_csv is not None else None]
    signature = fingerprint([sha256(data).hexdigest() if data is not None else None for data in uploads])
    try:
        payload = prepare_stock_import(*uploads, forest, loss)
    except InvalidImport as error:
        raise failure(422, "INVALID_IMPORT", str(error), errors=error.errors) from None
    except (ValueError, OSError):
        raise failure(503, "SCREENING_UNAVAILABLE", "Pemeriksaan raster demo gagal.") from None

    batch_id = ObjectId()
    preview = {"id": str(batch_id), "status": "READY", "lot_count": len(payload["lots"]),
               "plot_count": len(payload["plots"]), "received_kg": sum(lot["kg"] for lot in payload["lots"])}

    def save(session):
        db.imports.insert_one({"_id": batch_id, "coop_id": user["coop_id"], "created_by": user["_id"],
                               "created_at": utc_now(), "status": "READY", "version": 1,
                               "layer_versions": versions, "payload": payload}, session=session)
        return preview

    return idempotent_write(db, user, "POST /v1/imports", key, signature, save)


def _by_code(collection, coop_id, field, codes, session):
    return {row[field]: row for row in collection.find({"coop_id": coop_id, field: {"$in": list(codes)}},
                                                       session=session)}


def _insert_many(collection, records, session):
    if records:
        collection.insert_many(records, session=session)


def _write_plots(db, payload, versions, common, session):
    coop_id = common["coop_id"]
    farmer_codes = {plot["farmer_code"] for plot in payload["plots"]}
    farmers = _by_code(db.farmers, coop_id, "farmer_code", farmer_codes, session)
    new_farmers = [{**common, "_id": ObjectId(), "farmer_code": code} for code in sorted(farmer_codes - farmers.keys())]
    _insert_many(db.farmers, new_farmers, session)
    farmers.update({row["farmer_code"]: row for row in new_farmers})

    plots = _by_code(db.plots, coop_id, "plot_code", [row["plot_code"] for row in payload["plots"]], session)
    checks = {row["plot_code"]: row for row in payload["checks"]}
    layer_version = fingerprint(versions)
    new_plots, new_checks = [], []
    for row in payload["plots"]:
        code = row["plot_code"]
        owner = farmers[row["farmer_code"]]["_id"]
        signature = fingerprint(row)
        current = plots.get(code)
        if current:
            if current["source_digest"] != signature or current["farmer_id"] != owner:
                raise failure(409, "PLOT_CHANGED", f"Data kebun {code} berbeda dari impor sebelumnya.")
            if current["layer_version"] != layer_version:
                raise failure(409, "MAP_CHANGED", f"Kebun {code} memerlukan pemeriksaan ulang versi peta.")
            continue
        plot = {**common, **row, "_id": ObjectId(), "farmer_id": owner, "source_digest": signature,
                "geometry_version": 1, "layer_version": layer_version}
        plots[code] = plot
        new_plots.append(plot)
        new_checks.append({**common, **checks[code], "plot_id": plot["_id"], "geometry_version": 1,
                           "layer_version": layer_version, "layer_versions": versions})
    _insert_many(db.plots, new_plots, session)
    _insert_many(db.geo_checks, new_checks, session)
    return plots, checks


def _write_lots(db, rows, plots, checks, common, session):
    existing = _by_code(db.lots, common["coop_id"], "lot_code", [row["lot_code"] for row in rows], session)
    new_lots = []
    for row in rows:
        code = row["lot_code"]
        signature = fingerprint(row)
        if code in existing:
            if existing[code]["source_digest"] != signature:
                raise failure(409, "LOT_CHANGED", f"Data lot {code} berbeda dari impor sebelumnya.")
            continue
        plot = plots[row["plot_code"]]
        new_lots.append({**common, **row, "plot_id": plot["_id"], "farmer_id": plot["farmer_id"],
                         "geo_status": checks[plot["plot_code"]]["status"], "source_digest": signature,
                         "synthetic": checks[plot["plot_code"]]["synthetic"],
                         "active_allocation_id": None})
    _insert_many(db.lots, new_lots, session)
    return {"added_lots": len(new_lots), "existing_lots": len(existing),
            "added_kg": sum(row["kg"] for row in new_lots)}


def _write_harvest_history(db, rows, plots, common, session):
    if not rows:
        return
    ids = [plots[row["plot_code"]]["_id"] for row in rows]
    existing = {(row["plot_id"], row["season"]): row for row in db.harvest_history.find(
        {"coop_id": common["coop_id"], "plot_id": {"$in": ids}}, session=session)}
    new_history = []
    for row, plot_id in zip(rows, ids, strict=True):
        current = existing.get((plot_id, row["season"]))
        if not current:
            new_history.append({**common, **row, "plot_id": plot_id})
        elif any(current[key] != value for key, value in row.items()):
            raise failure(409, "HARVEST_CHANGED", f"Riwayat panen {row['plot_code']} berbeda dari impor sebelumnya.")
    _insert_many(db.harvest_history, new_history, session)


@router.post("/imports/{import_id}/commit", response_model=ImportCommit)
def commit_import(import_id: str, request: Request, user: Manager, key: IdempotencyKey, db=Depends(database)):
    batch_id = object_id(import_id)
    _, _, versions = _rasters(request.app.state.settings)

    def commit(session):
        query = {"_id": batch_id, "coop_id": user["coop_id"], "created_by": user["_id"]}
        batch = db.imports.find_one(query, session=session)
        if not batch:
            raise failure(404, "IMPORT_NOT_FOUND", "Batch impor tidak ditemukan.")
        if batch["status"] == "COMMITTED":
            return batch["result"]
        if batch["layer_versions"] != versions:
            raise failure(409, "MAP_CHANGED", "Versi peta berubah. Buat pratinjau impor baru.")

        common = {"coop_id": user["coop_id"], "created_at": utc_now(), "version": 1}
        payload = batch["payload"]
        plots, checks = _write_plots(db, payload, versions, common, session)
        counts = _write_lots(db, payload["lots"], plots, checks, common, session)
        if counts["added_lots"]:
            stock_fence(db, user["coop_id"], session)
        _write_harvest_history(db, payload["history"], plots, common, session)
        result = {"id": str(batch_id), "status": "COMMITTED", **counts}
        db.imports.update_one(query, {"$set": {"status": "COMMITTED", "result": result,
                                              "committed_at": utc_now()},
                                     "$unset": {"payload": ""}, "$inc": {"version": 1}}, session=session)
        return result

    return idempotent_write(db, user, f"POST /v1/imports/{batch_id}/commit", key, str(batch_id), commit)


@router.get("/lots", response_model=Inventory)
def list_stock(request: Request, user: Manager, db=Depends(database), offset: Annotated[int, Query(ge=0)] = 0,
               limit: Annotated[int, Query(ge=1, le=1_000)] = 100):
    # Match the separation rule in workflow.current_stock. Only the demo may
    # assume separation for an unspecified value. Explicit False always holds.
    unseparated = {"$ne": ["$physically_separate", True]}
    if request.app.state.settings.demo_mode:
        unseparated = {"$and": [unseparated, {"$or": [
            {"$ne": ["$synthetic", True]}, {"$eq": ["$physically_separate", False]},
        ]}]}
    bucket = {"$switch": {"branches": [
        {"case": {"$or": [{"$ne": ["$active_allocation_id", None]}, {"$ne": ["$reserved_ref", ""]}]},
         "then": "allocated"},
        {"case": {"$or": [{"$ne": ["$geo_status", "CLEAR"]}, {"$ne": ["$risk_flag", "CLEAR"]}, unseparated]},
         "then": "held"},
        {"case": {"$ne": ["$evidence_state", "COMPLETE"]}, "then": "missing"},
    ], "default": "ready"}}
    result, = db.lots.aggregate([
        {"$match": {"coop_id": user["coop_id"]}},
        {"$set": {"bucket": bucket}},
        {"$facet": {"items": [{"$sort": {"lot_code": 1}}, {"$skip": offset}, {"$limit": limit}],
                    "totals": [{"$group": {"_id": "$bucket", "count": {"$sum": 1}, "kg": {"$sum": "$kg"}}}]}},
    ])
    return {"items": [public_document(row) for row in result["items"]],
            "lot_count": sum(row["count"] for row in result["totals"]),
            "total_kg": sum(row["kg"] for row in result["totals"]),
            "by_bucket_kg": {**dict.fromkeys(BUCKETS, 0), **{row["_id"]: row["kg"] for row in result["totals"]}}}


class RasterSummary(BaseModel):
    source: str | None = None
    covered_ha: float
    coverage_pct: float
    coverage_complete: bool
    signal_ha: float | None
    loss_by_year_ha: dict[str, float] | None = None


class GeoCheck(BaseModel):
    plot_code: str
    synthetic: bool
    area_crs: str
    plot_area_ha: float
    deed_area_ha: float
    deed_difference_pct: float
    status: Literal["CLEAR", "REVIEW", "UNKNOWN"]
    hold: bool
    reasons: list[str]
    forest_2020: RasterSummary
    loss: RasterSummary
    overlap: RasterSummary
    geometry_version: int
    layer_versions: dict[str, str]


class HarvestEntry(BaseModel):
    season: int
    kg: int
    source: str


class PlotScreening(BaseModel):
    id: str
    plot_code: str
    geom: dict
    check: GeoCheck
    harvest_history: list[HarvestEntry]


@router.get("/plots/{plot_id}/checks", response_model=PlotScreening, response_model_exclude_unset=True)
def plot_checks(plot_id: str, user: Manager, db=Depends(database)):
    identifier = object_id(plot_id)
    plot = db.plots.find_one({"_id": identifier, "coop_id": user["coop_id"]})
    if not plot:
        raise failure(404, "PLOT_NOT_FOUND", "Kebun tidak ditemukan.")
    scope = {"plot_id": identifier, "coop_id": user["coop_id"]}
    check = db.geo_checks.find_one({**scope, "geometry_version": plot["geometry_version"],
                                   "layer_version": plot["layer_version"]})
    if check is None:
        raise failure(404, "CHECK_NOT_FOUND", "Hasil pemeriksaan kebun tidak ditemukan.")
    return {"id": str(identifier), "plot_code": plot["plot_code"], "geom": plot["geom"], "check": check,
            "harvest_history": list(db.harvest_history.find(scope).sort("season", 1))}

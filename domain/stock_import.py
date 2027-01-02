"""Validation and spatial screening of a demo stock import."""

import csv
from datetime import date, timedelta
from io import StringIO
import json
import re
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, ValidationError
from shapely.geometry import mapping
from shapely.geometry.polygon import orient

from geo.screening import check_synthetic_plots, validate_plot_feature


MAX_BYTES = 1_000_000
MAX_ROWS = 1_000
SIMULATION_START = date(2026, 12, 29)
CODE_PATTERN = r"^[A-Za-z0-9_-]{1,40}$"
Code = Annotated[str, StringConstraints(strip_whitespace=True, pattern=CODE_PATTERN)]


def _integer(value):
    if not re.fullmatch(r"[0-9]+", value):
        raise ValueError("harus berupa bilangan bulat")
    return value


def _iso_date(value):
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("gunakan tanggal YYYY-MM-DD")
    return value


PositiveInteger = Annotated[int, BeforeValidator(_integer), Field(gt=0, le=2**53 - 1)]


class LotRow(BaseModel):
    farmer_code: Code
    plot_code: Code
    lot_code: Code
    commodity: Code
    grade: Code
    kg: PositiveInteger
    price_idr_kg: PositiveInteger
    ready_day: Annotated[PositiveInteger, Field(le=(date.max - SIMULATION_START).days + 1)]
    harvest_date: Annotated[date, BeforeValidator(_iso_date)]
    lon: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
    lat: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
    evidence_state: Literal["COMPLETE", "MISSING"]
    risk_flag: Literal["CLEAR", "REVIEW"]
    reserved_ref: Literal["", "LEGACY-01"]
    physically_separate: bool | None = None


class HarvestRow(BaseModel):
    plot_code: Code
    season: Annotated[PositiveInteger, Field(ge=1900, le=9999)]
    kg: PositiveInteger
    source: Literal["SYNTHETIC"]


class InvalidImport(ValueError):
    def __init__(self, errors):
        super().__init__("Periksa galat pada berkas impor.")
        self.errors = errors


def _error(errors, filename, line, message):
    errors.append({"file": filename, "line": line, "message": message})


def _csv_rows(content, filename, model, errors):
    try:
        reader = csv.DictReader(StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
        header = reader.fieldnames or []
        required = {key for key, field in model.model_fields.items() if field.is_required()}
        if len(set(header)) != len(header) or not required <= set(header) <= model.model_fields.keys():
            _error(errors, filename, 1, "Kolom CSV kurang, berlebih, atau duplikat.")
            return
        for index, row in enumerate(reader, start=1):
            if index > MAX_ROWS:
                _error(errors, filename, reader.line_num, f"Maksimal {MAX_ROWS} baris data.")
                return
            if None in row or None in row.values():
                _error(errors, filename, reader.line_num, "Jumlah kolom tidak sesuai header.")
                continue
            values = {key: value.strip() for key, value in row.items()}
            if values.get("physically_separate") == "":
                values["physically_separate"] = None
            try:
                yield reader.line_num, model.model_validate(values)
            except ValidationError as error:
                message = ", ".join(f"{item['loc'][0]}: {item['msg']}" for item in error.errors())
                _error(errors, filename, reader.line_num, message)
    except UnicodeDecodeError:
        _error(errors, filename, None, "CSV harus memakai UTF-8.")
    except csv.Error as error:
        _error(errors, filename, reader.line_num, f"CSV tidak valid ({error}).")


def _plot_features(content, errors):
    try:
        collection = json.loads(content.decode("utf-8-sig"))
    except ValueError:
        _error(errors, "plots_geojson", None, "GeoJSON harus berupa JSON UTF-8 yang valid.")
        return {}

    if (not isinstance(collection, dict) or collection.get("type") != "FeatureCollection"
            or not isinstance(collection.get("features"), list)):
        _error(errors, "plots_geojson", None, "GeoJSON harus berisi FeatureCollection.")
        return {}
    if len(collection["features"]) > MAX_ROWS:
        _error(errors, "plots_geojson", None, f"Maksimal {MAX_ROWS} fitur kebun.")
        return {}

    plots = {}
    for index, feature in enumerate(collection["features"], start=1):
        try:
            code, polygon, deed_ha = validate_plot_feature(feature)
            if feature["properties"].get("synthetic") is not True:
                raise ValueError("Impor contoh B02 memerlukan penanda synthetic=true pada setiap kebun.")
            if not re.fullmatch(CODE_PATTERN, code):
                raise ValueError("plot_code harus berupa 1–40 huruf, angka, garis bawah, atau tanda hubung.")
            if code in plots:
                raise ValueError(f"plot_code duplikat: {code}")
        except ValueError as error:
            _error(errors, "plots_geojson", index, str(error))
            continue
        geometry = json.loads(json.dumps(mapping(orient(polygon))))
        plots[code] = {"geom": geometry, "deed_ha": deed_ha}
    return plots


def prepare_stock_import(stock_csv, plots_geojson, harvest_csv, forest_path, loss_path):
    errors = []
    plots = _plot_features(plots_geojson, errors)
    farmers_by_plot = {}
    lots = {}
    for line, row in _csv_rows(stock_csv, "stock_csv", LotRow, errors):
        if row.lot_code in lots:
            _error(errors, "stock_csv", line, f"lot_code duplikat: {row.lot_code}")
            continue
        if row.plot_code not in plots:
            _error(errors, "stock_csv", line, f"Poligon {row.plot_code} tidak ditemukan.")
            continue
        if farmers_by_plot.get(row.plot_code, row.farmer_code) != row.farmer_code:
            _error(errors, "stock_csv", line, f"Petani untuk {row.plot_code} berbeda antarbaris.")
            continue
        ready_on = SIMULATION_START + timedelta(days=row.ready_day - 1)
        if row.harvest_date > ready_on:
            _error(errors, "stock_csv", line, "Tanggal panen melebihi tanggal stok siap.")
            continue
        farmers_by_plot[row.plot_code] = row.farmer_code
        lots[row.lot_code] = {
            **row.model_dump(mode="json"),
            "ready_on": ready_on.isoformat(),
            "age_at_ready_days": (ready_on - row.harvest_date).days,
        }
    if not lots and not errors:
        _error(errors, "stock_csv", None, "CSV harus memiliki minimal satu lot.")

    history = {}
    if harvest_csv is not None:
        for line, row in _csv_rows(harvest_csv, "harvest_csv", HarvestRow, errors):
            key = row.plot_code, row.season
            if row.plot_code not in farmers_by_plot:
                _error(errors, "harvest_csv", line, f"Kebun {row.plot_code} tidak dirujuk stok.")
            elif key in history:
                _error(errors, "harvest_csv", line, f"Musim {row.season} untuk {row.plot_code} duplikat.")
            else:
                history[key] = row.model_dump()
    if errors:
        raise InvalidImport(errors)

    features = [
        {"type": "Feature", "geometry": plots[code]["geom"],
         "properties": {"plot_code": code, "deed_ha": plots[code]["deed_ha"]}}
        for code in farmers_by_plot
    ]
    checks = check_synthetic_plots(features, forest_path, loss_path)
    return {
        "lots": list(lots.values()),
        "plots": [{"plot_code": code, "farmer_code": farmer, **plots[code]}
                  for code, farmer in farmers_by_plot.items()],
        "checks": checks,
        "history": list(history.values()),
    }

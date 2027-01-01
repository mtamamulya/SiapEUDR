"""Independent B01 screening against real JRC V4 and Hansen v1.13 rasters."""

import argparse
import json
from math import isclose, isfinite
from pathlib import Path

import rasterio
from rasterio.crs import CRS
from rasterio.errors import WindowError
from rasterio.features import geometry_window

from geo.screening import (GAYO_UTM, LOSS_CUTOFF, WGS84, _areas_by_value, _hectares,
                           _layer_summary, _select_plots, validate_plot_features)


HANSEN_LAST_YEAR_CODE = 25


def _validate_raster(raster, nodata_values, resolution):
    if (raster.crs != CRS.from_string(WGS84) or raster.dtypes != ("uint8",)
            or raster.nodata not in nodata_values
            or not all(isclose(size, resolution, rel_tol=0, abs_tol=1e-12) for size in raster.res)):
        raise ValueError(f"{raster.name}: CRS, resolusi, tipe band, atau NoData tidak cocok dengan produk.")


def _metadata(raster):
    return {"file": Path(raster.name).name, "crs": str(raster.crs), "bounds": tuple(raster.bounds),
            "resolution_degrees": raster.res, "shape": raster.shape, "nodata": raster.nodata}


def _measure(raster, datamask, polygon):
    try:
        window = geometry_window(raster, [polygon])
    except WindowError:
        return {}, False, 0.0

    transform = raster.window_transform(window)
    values = raster.read(1, window=window)
    valid = raster.read_masks(1, window=window) != 0
    water_ha = 0.0
    if datamask is None:
        if (values[valid] > 1).any():
            raise ValueError("JRC V4 memakai kode valid 0 (nonhutan) dan 1 (hutan).")
    else:
        mask_codes = datamask.read(1, window=window)
        mask_valid = datamask.read_masks(1, window=window) != 0
        if (mask_codes[mask_valid] > 2).any():
            raise ValueError("Datamask Hansen memakai kode valid 0, 1, dan 2.")
        water = mask_valid & (mask_codes == 2)
        if water.any():
            water_areas, _ = _areas_by_value(mask_codes, water, transform, polygon)
            water_ha = water_areas.get(2, 0.0)
        valid &= mask_valid & (mask_codes == 1)
        if (values[valid] > HANSEN_LAST_YEAR_CODE).any():
            raise ValueError("Lossyear Hansen v1.13 memakai kode 0–25 pada daratan yang dipetakan.")

    areas, complete = _areas_by_value(values, valid, transform, polygon)
    return areas, complete, water_ha


def _plot_result(plot, raster, datamask):
    code, polygon, deed_ha = plot
    plot_ha = float(_hectares([polygon]).iloc[0])
    if not isfinite(plot_ha) or plot_ha <= 0:
        raise ValueError(f"{code}: luas Polygon tidak dapat dihitung dalam {GAYO_UTM}.")
    areas, complete, water_ha = _measure(raster, datamask, polygon)
    is_hansen = datamask is not None
    if is_hansen:
        signal = sum((area for year, area in areas.items() if year > LOSS_CUTOFF), start=0.0)
        signal_reason = "LOSS_AFTER_2020"
    else:
        signal = areas.get(1, 0.0)
        signal_reason = "FOREST_2020"
    reasons = []
    if not complete:
        reasons.append("SOURCE_COVERAGE_INCOMPLETE")
    if signal > 0:
        reasons.append(signal_reason)
    status = "UNKNOWN" if not complete else "REVIEW" if signal > 0 else "CLEAR"
    result = {"plot_code": code, "plot_area_ha": plot_ha, "deed_area_ha": deed_ha,
              "source_status": status, "source_reasons": reasons,
              **_layer_summary(areas, complete, plot_ha, signal)}
    if is_hansen:
        result["loss_by_year_ha"] = {str(2000 + year): areas[year] for year in sorted(areas) if year}
        result["permanent_water_ha"] = water_ha
    return result


def check_jrc_plots(features, forest_path):
    """Assess 2020 forest cover on its own JRC V4 grid."""
    plots = validate_plot_features(features)
    with rasterio.open(forest_path) as forest:
        _validate_raster(forest, (None, 255), 1 / 12_000)
        return {"dataset": "JRC GFC2020 V4", "area_crs": GAYO_UTM, "raster": _metadata(forest),
                "plots": [_plot_result(plot, forest, None) for plot in plots]}


def check_hansen_plots(features, loss_path, datamask_path):
    """Assess post-2020 loss on Hansen v1.13 mapped land."""
    plots = validate_plot_features(features)
    if "_datamask_" in Path(loss_path).name.lower() or "_lossyear_" in Path(datamask_path).name.lower():
        raise ValueError("Layer lossyear dan datamask Hansen tertukar.")
    with rasterio.open(loss_path) as loss, rasterio.open(datamask_path) as datamask:
        _validate_raster(loss, (None, 255), 0.00025)
        _validate_raster(datamask, (None, 0, 255), 0.00025)
        if loss.shape != datamask.shape or loss.transform != datamask.transform:
            raise ValueError("Lossyear dan datamask Hansen harus memakai grid yang sama.")
        return {"dataset": "Hansen Global Forest Change v1.13 (2000–2025)", "area_crs": GAYO_UTM,
                "raster": _metadata(loss), "datamask": _metadata(datamask),
                "plots": [_plot_result(plot, loss, datamask) for plot in plots]}


def main():
    parser = argparse.ArgumentParser(description="Pemeriksaan B01 memakai peta referensi asli secara terpisah.")
    sources = parser.add_subparsers(dest="source", required=True)
    for name in ("jrc", "hansen"):
        source = sources.add_parser(name)
        source.add_argument("raster", type=Path)
        if name == "hansen":
            source.add_argument("datamask", type=Path)
        source.add_argument("--plots", type=Path, default=Path("data/kebun-demo.geojson"))
        source.add_argument("--plot", nargs="+", help="Pilih kode kebun. Bawaan mencakup semua kebun.")
    args = parser.parse_args()
    try:
        collection = json.loads(args.plots.read_text(encoding="utf-8-sig"))
        if (not isinstance(collection, dict) or collection.get("type") != "FeatureCollection"
                or not isinstance(collection.get("features"), list)):
            raise ValueError("GeoJSON harus berisi FeatureCollection.")
        features = collection["features"]
        if args.plot:
            features = _select_plots(features, args.plot)
        if args.source == "jrc":
            report = check_jrc_plots(features, args.raster)
        else:
            report = check_hansen_plots(features, args.raster, args.datamask)
    except (ValueError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()

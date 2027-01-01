"""B01 screening for the paired synthetic Gayo GeoTIFFs."""

import argparse
from collections import defaultdict
import json
from math import isclose, isfinite
from pathlib import Path
from sys import float_info

from geopandas import GeoSeries
import rasterio
from rasterio.crs import CRS
from rasterio.errors import WindowError
from rasterio.features import geometry_window, shapes
from shapely import Polygon, get_parts, is_valid_reason
from shapely.geometry import shape


WGS84 = "EPSG:4326"
GAYO_UTM = "EPSG:32647"
NODATA = 255
LOSS_CUTOFF = 20
DEED_TOLERANCE_PCT = 10
# Ignore floating-point slivers where a plot edge and a pixel edge coincide.
EDGE_TOLERANCE = 1e-9


def _is_number(value):
    return type(value) in (int, float) and -float_info.max <= value <= float_info.max


def validate_plot_feature(feature):
    """Validate a WGS84 GeoJSON feature and return its code, polygon, and deed area."""
    if not isinstance(feature, dict) or feature.get("type") != "Feature":
        raise ValueError("Masukan harus berupa Feature GeoJSON.")
    properties = feature.get("properties")
    if not isinstance(properties, dict):
        raise ValueError("Feature harus memiliki properties.")
    code = properties.get("plot_code")
    if not isinstance(code, str) or not code.strip():
        raise ValueError("plot_code harus diisi.")
    if code != code.strip():
        raise ValueError(f"Spasi di awal atau akhir kode kebun: {code!r}")
    deed_ha = properties.get("deed_ha")
    if not _is_number(deed_ha) or deed_ha <= 0:
        raise ValueError(f"{code}: deed_ha harus berupa angka positif.")

    geometry = feature.get("geometry")
    if not isinstance(geometry, dict) or geometry.get("type") != "Polygon":
        raise ValueError(f"{code}: geometri harus berupa Polygon GeoJSON.")
    coordinates = geometry.get("coordinates")
    if not isinstance(coordinates, list) or not coordinates:
        raise ValueError(f"{code}: Polygon kosong.")

    rings = []
    for ring in coordinates:
        if not isinstance(ring, list) or len(ring) < 4 or ring[0] != ring[-1]:
            raise ValueError(f"{code}: cincin Polygon harus tertutup dan memiliki minimal empat posisi.")
        for position in ring:
            if (not isinstance(position, list) or len(position) not in (2, 3)
                    or not all(_is_number(value) for value in position)
                    or not -180 <= position[0] <= 180 or not -90 <= position[1] <= 90):
                raise ValueError(f"{code}: posisi WGS84 harus berurutan bujur lalu lintang.")
        rings.append([position[:2] for position in ring])

    polygon = Polygon(rings[0], holes=rings[1:])
    if not polygon.is_valid:
        raise ValueError(f"{code}: Polygon tidak valid ({is_valid_reason(polygon)}).")
    return code, polygon, deed_ha


def validate_plot_features(features):
    plots = []
    codes = set()
    for feature in features:
        plot = validate_plot_feature(feature)
        code = plot[0]
        if code in codes:
            raise ValueError(f"Kode kebun duplikat: {code}")
        codes.add(code)
        plots.append(plot)
    return plots


def _validate_rasters(forest, loss):
    for dataset in (forest, loss):
        if dataset.driver != "GTiff" or dataset.tags().get("TIFFTAG_IMAGEDESCRIPTION") != "SYNTHETIC TEST DATA ONLY":
            raise ValueError("Raster harus bertanda sintetis B01.")
        if dataset.shape != (400, 400):
            raise ValueError("Raster sintetis B01 harus berukuran 400 × 400.")
        if (dataset.crs != CRS.from_epsg(4326) or dataset.dtypes != ("uint8",)
                or dataset.nodata != NODATA):
            raise ValueError(f"{dataset.name}: raster sintetis harus EPSG:4326, uint8 satu band, NoData 255.")
    if forest.shape != loss.shape or forest.transform != loss.transform:
        raise ValueError("Raster tutupan dan kehilangan sintetis harus memakai grid yang sama.")
    # Validate the whole demo grid, including pixels outside the requested plots.
    for layer, raster, allowed in (("tutupan", forest, {0, 1}), ("kehilangan", loss, {0, 20, 22, 23})):
        for _, window in raster.block_windows(1):
            codes = raster.read(1, window=window).ravel()
            if not set(codes.tolist()) <= allowed | {NODATA}:
                raise ValueError(f"Kode piksel {layer} tidak valid. Periksa apakah layer tertukar.")


def _hectares(geometries):
    return GeoSeries(geometries, crs=WGS84).to_crs(GAYO_UTM).area / 10_000


def _areas_by_value(values, valid, transform, polygon):
    classes = []
    clipped = []
    minimum_area = polygon.area * EDGE_TOLERANCE
    for footprint, value in shapes(values, mask=valid, transform=transform):
        # Measurements include fractions of pixels along plot edges and holes.
        intersection = polygon.intersection(shape(footprint))
        for part in get_parts(intersection):
            if part.area > minimum_area:
                classes.append(int(value))
                clipped.append(part)
    if not clipped:
        return {}, False

    areas = defaultdict(float)
    for value, hectares in zip(classes, _hectares(clipped), strict=True):
        areas[value] += hectares
    complete = isclose(sum(part.area for part in clipped), polygon.area, rel_tol=EDGE_TOLERANCE)
    return dict(areas), complete


def _raster_areas(forest, loss, polygon):
    try:
        window = geometry_window(forest, [polygon])
    except WindowError:
        return ({}, False), ({}, False), ({}, False)

    cover = forest.read(1, window=window, masked=True).filled(NODATA)
    years = loss.read(1, window=window, masked=True).filled(NODATA)
    cover_valid = cover != NODATA
    loss_valid = years != NODATA
    transform = forest.window_transform(window)
    common_valid = cover_valid & loss_valid
    overlap = ((cover == 1) & (years > LOSS_CUTOFF)).astype("uint8")
    return (
        _areas_by_value(cover, cover_valid, transform, polygon),
        _areas_by_value(years, loss_valid, transform, polygon),
        _areas_by_value(overlap, common_valid, transform, polygon),
    )


def _layer_summary(areas, complete, plot_ha, signal_ha):
    covered_ha = sum(areas.values(), start=0.0)
    return {
        "covered_ha": covered_ha,
        "coverage_pct": 100.0 if complete else min(100.0, 100 * covered_ha / plot_ha),
        "coverage_complete": complete,
        "signal_ha": signal_ha if areas else None,
    }


def _check_plot(code, polygon, deed_ha, forest, loss):
    plot_ha = float(_hectares([polygon]).iloc[0])
    if not isfinite(plot_ha) or plot_ha <= 0:
        raise ValueError(f"{code}: luas Polygon tidak dapat dihitung dalam {GAYO_UTM}.")
    difference_pct = abs(plot_ha - deed_ha) / deed_ha * 100
    if not isfinite(difference_pct):
        raise ValueError(f"{code}: deed_ha di luar rentang penghitungan selisih luas.")
    (cover, cover_complete), (years, loss_complete), (overlap, common_complete) = _raster_areas(
        forest, loss, polygon
    )
    forest_signal = cover.get(1, 0.0)
    loss_signal = sum((area for year, area in years.items() if year > LOSS_CUTOFF), start=0.0)

    reasons = []
    if not cover_complete:
        reasons.append("FOREST_INCOMPLETE_COVERAGE")
    if not loss_complete:
        reasons.append("LOSS_INCOMPLETE_COVERAGE")
    if forest_signal:
        reasons.append("FOREST_2020")
    if loss_signal:
        reasons.append("LOSS_AFTER_2020")
    if difference_pct > DEED_TOLERANCE_PCT:
        reasons.append("AREA_MISMATCH")
    if not (cover_complete and loss_complete):
        status = "UNKNOWN"
    else:
        status = "REVIEW" if reasons else "CLEAR"

    loss_summary = _layer_summary(years, loss_complete, plot_ha, loss_signal)
    loss_summary["loss_by_year_ha"] = {str(2000 + year): years[year] for year in sorted(years) if year}
    return {
        "plot_code": code,
        "synthetic": True,
        "area_crs": GAYO_UTM,
        "plot_area_ha": plot_ha,
        "deed_area_ha": deed_ha,
        "deed_difference_pct": difference_pct,
        "status": status,
        "hold": status != "CLEAR",
        "reasons": reasons,
        "forest_2020": {"source": Path(forest.name).name,
                        **_layer_summary(cover, cover_complete, plot_ha, forest_signal)},
        "loss": {"source": Path(loss.name).name, **loss_summary},
        "overlap": _layer_summary(overlap, common_complete, plot_ha, overlap.get(1, 0.0)),
    }


def _screen_synthetic(features, forest_path, loss_path, *, validate_only):
    plots = validate_plot_features(features)
    if Path(forest_path).samefile(loss_path):
        raise ValueError("Raster tutupan dan kehilangan harus berbeda.")
    with rasterio.open(forest_path) as forest, rasterio.open(loss_path) as loss:
        _validate_rasters(forest, loss)
        if validate_only:
            return plots
        return [_check_plot(*plot, forest, loss) for plot in plots]


def validate_synthetic_inputs(features, forest_path, loss_path):
    """Check the B01 v1.3 fixture pair and return validated plot tuples."""
    return _screen_synthetic(features, forest_path, loss_path, validate_only=True)


def check_synthetic_plots(features, forest_path, loss_path):
    """Return serializable screening results for WGS84 Polygon Features."""
    return _screen_synthetic(features, forest_path, loss_path, validate_only=False)


def main():
    parser = argparse.ArgumentParser(description="Pemeriksaan B01 untuk dua GeoTIFF sintetis SiapEUDR.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--plot", nargs="+", help="Kode kebun yang diperiksa. Bawaan mencakup semua kebun.")
    args = parser.parse_args()
    try:
        collection = json.loads((args.data_dir / "kebun-demo.geojson").read_text(encoding="utf-8-sig"))
        if (not isinstance(collection, dict) or collection.get("type") != "FeatureCollection"
                or not isinstance(collection.get("features"), list)):
            raise ValueError("kebun-demo.geojson harus berisi FeatureCollection.")
        features = collection["features"]
        if args.plot:
            features = _select_plots(features, args.plot)
        results = check_synthetic_plots(
            features, args.data_dir / "simulasi-tutupan-2020.tif", args.data_dir / "simulasi-tahun-hilang.tif"
        )
    except (ValueError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(results, indent=2, allow_nan=False))


def _select_plots(features, codes):
    by_code = {}
    for feature in features:
        properties = feature.get("properties") if isinstance(feature, dict) else None
        code = properties.get("plot_code") if isinstance(properties, dict) else None
        if isinstance(code, str) and code in codes:
            if code in by_code:
                raise ValueError(f"Kode kebun duplikat: {code}")
            by_code[code] = feature
    missing = sorted(set(codes) - by_code.keys())
    if missing:
        raise ValueError(f"Kode kebun tidak ditemukan: {', '.join(missing)}")
    return [by_code[code] for code in codes]


if __name__ == "__main__":
    main()

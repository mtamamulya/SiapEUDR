"""Proyeksi terbatas untuk pembeli. Tidak meneruskan objek backend secara utuh."""

import math
import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from shapely.geometry import Polygon
from shapely.geometry.polygon import orient


WIB = timezone(timedelta(hours=7))
ROLES = {"MANAGER": "Pengurus", "FIELD": "Petugas", "SYSTEM": "Sistem"}
EVENTS = {
    "ORDER_CONFIRMED": ("Pesanan dikonfirmasi", "Batas pesanan telah diperiksa."),
    "G1_REJECTED": ("Kontak langsung ditolak", "Pengurus meminta jalur lain untuk melengkapi data."),
    "G1_FIELD_APPROVED": ("Tugas lapangan disetujui", "Petugas dapat melengkapi bukti asal yang kurang."),
    "LOCATION_REVIEW": ("Lokasi perlu dikonfirmasi", "Titik lama ditinjau. Batas kebun belum diubah."),
    "RESERVE_DAY": ("Tenggat diperbarui", "Pengurus meminta satu hari cadangan."),
    "EVIDENCE_RECEIVED": ("Berkas diterima", "Bukti baru menunggu tinjauan pengurus."),
    "EVIDENCE_ACCEPTED": ("Bukti asal ditinjau", "Bukti diterima untuk pemeriksaan ulang."),
    "REPLANNED": ("Susunan lot dihitung ulang", "Sistem menggunakan data stok dan bukti terbaru."),
    "G2_APPROVED": ("Alokasi disetujui", "Pengurus menetapkan lot untuk pesanan ini."),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def number(value, field):
    require(type(value) is int and value > 0, f"{field} harus bilangan bulat positif")
    return value


def code(value, field):
    require(isinstance(value, str) and re.fullmatch(r"[A-Z][A-Z0-9_-]{0,19}", value),
            f"{field} harus berupa kode samaran")
    return value


def local_time(value):
    stamp = datetime.fromisoformat(value)
    require(stamp.tzinfo is not None, "Zona waktu audit wajib ada")
    return stamp.astimezone(WIB)


def safe_polygon(geom):
    require(geom["type"] == "Polygon", "Gunakan GeoJSON Polygon WGS84")
    rings = geom["coordinates"]
    require(rings, "Poligon kosong")
    for ring in rings:
        require(len(ring) >= 4 and ring[0] == ring[-1], "Cincin poligon tidak tertutup")
        for point in ring:
            require(len(point) == 2 and all(type(v) in (int, float) and math.isfinite(v) for v in point)
                    and -180 <= point[0] <= 180 and -90 <= point[1] <= 90, "Koordinat tidak valid")
    polygon = Polygon(rings[0], rings[1:])
    require(polygon.is_valid and not polygon.is_empty and polygon.area > 0, "Poligon rusak")
    polygon = orient(polygon, sign=1)
    return {"type": "Polygon", "coordinates": [
        [list(point) for point in ring.coords] for ring in [polygon.exterior, *polygon.interiors]
    ]}


def _decisions(allocation, audit):
    events = []
    for event in audit:
        if event["order_id"] != allocation["order_id"]:
            continue
        if event["action"] in {"G2_REJECTED", "G2_REVOKED", "ALLOCATION_RELEASED"}:
            require(event.get("allocation_id") != allocation["allocation_id"]
                    and event.get("approval_id") != allocation["approval_id"], "Alokasi G2 dibatalkan")
        if event["action"] not in EVENTS:
            continue
        action = event["action"]
        role = event["role"]
        version = number(event["order_version"], "order_version")
        require(version <= allocation["order_version"], "Ada revisi pesanan yang lebih baru")
        if action == "G2_APPROVED" and event.get("allocation_id") != allocation["allocation_id"]:
            continue
        require(role in ROLES, "Peran audit tidak dikenali")
        if action.startswith("G") or action in {"EVIDENCE_ACCEPTED", "RESERVE_DAY"}:
            require(role == "MANAGER", "Keputusan memerlukan pengurus")
        if action == "G2_APPROVED":
            require(version == allocation["order_version"]
                    and event["approval_id"] == allocation["approval_id"]
                    and number(event["allocation_version"], "allocation_version") == allocation["allocation_version"],
                    "G2 bukan untuk versi aktif")
        title, reason = EVENTS[action]
        events.append((local_time(event["at"]), ROLES[role], title, reason, version, action))
    events.sort(key=lambda event: (event[0], event[-1] == "G2_APPROVED", event[-1], event[1], event[4]))
    require(events and events[-1][-1] == "G2_APPROVED" and
            sum(e[-1] == "G2_APPROVED" for e in events) == 1, "Audit G2 belum sah atau sudah usang")
    return events


def prepare(allocation, plots, audit):
    """Bangun satu sumber data tervalidasi untuk kedua format."""
    a = allocation
    require(a["status"] == "ACTIVE" and not a.get("released_at")
            and a["approval_id"] and a["allocation_id"] and a["order_id"], "Alokasi G2 tidak aktif")
    require(a["simulation"] is True, "Versi lomba hanya menerima simulasi")
    require(a["commodity"] == "ARABIKA" and a["grade"] in ("A", "B"), "Mutu tidak valid")
    require(a["origin"] == "Aceh Tengah, Aceh", "Wilayah di luar demo Gayo")
    meta = {k: code(a[k], k) for k in ("order_code", "allocation_code", "buyer_alias", "country")}
    for key in ("order_version", "allocation_version", "revision", "target_kg"):
        meta[key] = number(a[key], key)
    meta.update(grade=a["grade"], commodity=a["commodity"], origin=a["origin"], simulation=True)
    require(plots["type"] == "FeatureCollection" and "crs" not in plots,
            "Gunakan FeatureCollection WGS84 tanpa CRS alternatif")
    features = {}
    for feature in plots["features"]:
        key = feature["properties"]["plot_code"]
        require(key not in features, "Kode kebun ganda")
        features[key] = feature

    events = _decisions(a, audit)
    start, due = (date.fromisoformat(a[k]) for k in ("start_on", "due_on"))
    require(start <= events[-1][0].date() <= due, "Tanggal G2 di luar rentang pesanan")
    grouped = defaultdict(list)
    rows = []
    seen_ids, seen_codes = set(), set()
    for item in a["items"]:
        lot_id = item["lot_id"]
        lot = code(item["lot_code"], "lot_code")
        plot = code(item["plot_code"], "plot_code")
        farmer = code(item["farmer_code"], "farmer_code")
        require(lot_id and lot_id not in seen_ids and lot not in seen_codes, "Lot ganda atau kosong")
        seen_codes.add(lot)
        seen_ids.add(lot_id)
        require(plot in features, f"Geometri {plot} tidak tersedia")
        require(item["eligible"] is True and item["geo_status"] == "CLEAR"
                and item["evidence_state"] == "COMPLETE" and not item.get("hold_reason")
                and item["risk_flag"] == "CLEAR", f"Bukti atau status {lot} belum siap")
        require(item.get("physically_separate", not a.get("replacement", False)) is True,
                f"Pemisahan fisik {lot} belum dikonfirmasi")
        require(item["commodity"] == meta["commodity"] and item["grade"] == meta["grade"],
                f"Produk {lot} tidak cocok")
        require(not item.get("reserved_ref") and item["active_allocation_id"] == a["allocation_id"],
                f"{lot} tidak dialokasikan untuk pesanan ini")
        version = number(item["lot_version"], "lot_version")
        require(number(item["current_version"], "current_version") == version, f"Versi {lot} telah berubah")
        ready = date.fromisoformat(item["ready_on"])
        harvest = date.fromisoformat(item["harvest_date"])
        require(harvest <= ready <= due, f"Tanggal panen atau kesiapan {lot} tidak sesuai")
        row = dict(lot_code=lot, plot_code=plot, farmer_code=farmer,
                   kg=number(item["kg"], "kg"), harvest_date=harvest.isoformat(),
                   ready_on=ready.isoformat(), evidence_state="COMPLETE")
        rows.append(row)
        grouped[plot].append(row)

    require(sum(r["kg"] for r in rows) == meta["target_kg"], "Volume alokasi berbeda dari pesanan")
    rows.sort(key=lambda r: r["lot_code"])
    meta.update(start_on=start.isoformat(), due_on=due.isoformat(),
                ready_on=max(r["ready_on"] for r in rows),
                lot_count=len(rows), plot_count=len(grouped),
                farmer_count=len({r["farmer_code"] for r in rows}),
                approved_at=events[-1][0].isoformat())
    exported = []
    for plot, entries in sorted(grouped.items()):
        owners = {r["farmer_code"] for r in entries}
        require(len(owners) == 1, "Satu kebun hanya boleh memiliki satu kode petani")
        feature = features[plot]
        require(feature["type"] == "Feature" and feature["properties"]["synthetic"] is True,
                "Gunakan kebun sintetis")
        entries.sort(key=lambda r: r["lot_code"])
        props = dict(plot_code=plot, farmer_code=entries[0]["farmer_code"],
                     lot_codes=[r["lot_code"] for r in entries],
                     kg=sum(r["kg"] for r in entries), evidence_state="COMPLETE",
                     lots=[{k: r[k] for k in ("lot_code", "kg", "harvest_date", "ready_on")}
                           for r in entries], simulation=True)
        exported.append(dict(type="Feature", id=plot, properties=props,
                             geometry=safe_polygon(feature["geometry"])))
    return {"type": "FeatureCollection", "metadata": meta, "features": exported}, rows, events

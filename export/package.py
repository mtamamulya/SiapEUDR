"""Pembuatan pratinjau privat dan pemeriksaan izin unduh pada batas layanan."""

from hashlib import sha256
from io import BytesIO
import json
from math import ceil

from pypdf import PdfReader

from .document import AUDIT_CHUNK, CHUNK, Document, day, fmt, identity
from .model import prepare, require


def _json(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, allow_nan=False,
                      separators=(",", ":")).encode("utf-8")


def _verify(files, source, rows, events):
    """Baca kedua hasil serialisasi. Gagal sebelum manifest dikembalikan."""
    meta = source["metadata"]
    geo = json.loads(files["kebun.geojson"])
    require(geo["metadata"] == meta, "Identitas GeoJSON berbeda")
    found = {}
    for feature in geo["features"]:
        p = feature["properties"]
        require(p["plot_code"] == feature["id"] and feature["id"] not in found, "Fitur kebun ganda")
        require(p["lot_codes"] == [r["lot_code"] for r in p["lots"]], "Daftar lot GeoJSON berbeda")
        require(sum(r["kg"] for r in p["lots"]) == p["kg"], "Berat per kebun berbeda")
        found[feature["id"]] = p
    require(len(found) == meta["plot_count"] and sum(p["kg"] for p in found.values()) == meta["target_kg"],
            "Total GeoJSON berbeda")
    flat = sorted((r["lot_code"], plot, p["farmer_code"], r["kg"], r["harvest_date"], r["ready_on"])
                  for plot, p in found.items() for r in p["lots"])
    expected = [(r["lot_code"], r["plot_code"], r["farmer_code"], r["kg"],
                 r["harvest_date"], r["ready_on"]) for r in rows]
    require(flat == expected, "Rincian lot GeoJSON berbeda")
    require(geo == source, "Geometri atau atribut GeoJSON berubah")

    pages = [page.extract_text().splitlines() for page in PdfReader(BytesIO(files["ringkasan.pdf"])).pages]
    tables = ceil(len(rows) / CHUNK)
    require(len(pages) == 1 + tables + ceil(len(events) / AUDIT_CHUNK), "Halaman PDF tidak lengkap")
    require(all(identity(meta) in lines and "DATA SIMULASI" in lines for lines in pages),
            "Penanda versi atau simulasi PDF hilang")
    require(fmt(meta["target_kg"])+" kg" in pages[0], "Volume pada ringkasan PDF berbeda")
    for label, field in (("LOT", "lot_count"), ("KEBUN", "plot_count"), ("PETANI", "farmer_count")):
        require(pages[0][pages[0].index(label)+1] == str(meta[field]), "Jumlah pada ringkasan PDF berbeda")
    total = 0
    for offset in range(0, len(rows), CHUNK):
        part = rows[offset:offset+CHUNK]
        page = pages[1+offset//CHUNK]
        start = page.index("Kg") + 1
        end = page.index("Subtotal halaman (kg)")
        cells = []
        for r in part:
            cells.extend([r["lot_code"], r["plot_code"], r["farmer_code"], day(r["harvest_date"]),
                          day(r["ready_on"]), "Lengkap", fmt(r["kg"])])
        require(page[start:end] == cells, "Rincian PDF berbeda dari alokasi")
        subtotal = sum(r["kg"] for r in part)
        require(page[end+1] == fmt(subtotal) and page[end+3] == fmt(meta["target_kg"])+" kg",
                "Subtotal atau total PDF berbeda")
        total += subtotal
    require(total == meta["target_kg"], "Total register PDF berbeda")
    for i, (stamp, role, title, reason, version, _) in enumerate(events):
        page = pages[1 + tables + i // AUDIT_CHUNK]
        start = page.index("Tindakan dan dasar keputusan") + 1 + (i % AUDIT_CHUNK) * 6
        require(page[start:start+6] == [day(stamp.date().isoformat()), stamp.strftime("%H.%M WIB"),
                                       role, f"Pesanan v{version}", title, reason], "Riwayat PDF berbeda")


def _inventory(files, revision):
    return {name: {"revision": revision, "bytes": len(data), "sha256": sha256(data).hexdigest()}
            for name, data in sorted(files.items())}


def build_package(allocation, plots, audit):
    """Bentuk dua berkas di memori. Backend menyimpan hasil privat dan menangani G3."""
    try:
        geo, rows, events = prepare(allocation, plots, audit)
    except (KeyError, TypeError, IndexError, AttributeError) as exc:
        raise ValueError(f"Snapshot ekspor belum lengkap: {exc}") from exc
    meta = geo["metadata"]
    files = {"kebun.geojson": _json(geo), "ringkasan.pdf": Document(geo, rows, events).render()}
    _verify(files, geo, rows, events)
    manifest = {
        **meta,
        "format_version": "1.0",
        "files": _inventory(files, meta["revision"]),
    }
    return {"status": "PREVIEW", "files": files, "manifest": manifest}


def files_for_download(package, approval, current):
    """Pemeriksaan tambahan setelah G3. Ketiga argumen berasal dari backend tepercaya.

    Riki tetap memeriksa kepemilikan sesi, kesegaran data dan status di database.
    Fungsi ini tidak membuat izin, menulis penyimpanan, atau mengubah versi.
    """
    manifest = package["manifest"]
    if not (isinstance(approval, dict) and isinstance(current, dict)
            and package["status"] == "PUBLISHED" and approval.get("gate") == "G3"
            and approval.get("status") == "APPLIED" and approval.get("role") == "MANAGER"
            and current.get("active") is True and current.get("checks_current") is True):
        raise PermissionError("Paket belum mendapat izin unduh aktif")
    for key in ("order_code", "order_version", "allocation_code", "allocation_version", "revision"):
        if not (type(current.get(key)) is type(approval.get(key)) is type(manifest[key])
                and current.get(key) == approval.get(key) == manifest[key]):
            raise PermissionError("Persetujuan tidak sesuai dengan versi aktif")
    files = package["files"]
    if (set(files) != {"ringkasan.pdf", "kebun.geojson"}
            or _inventory(files, manifest["revision"]) != manifest["files"]
            or approval.get("files") != manifest["files"]):
        raise PermissionError("Berkas berubah sejak persetujuan")
    return dict(files)

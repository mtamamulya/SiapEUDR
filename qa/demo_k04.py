"""Pratinjau K04 dari hasil K03. Semua izin dan waktu di sini bersifat simulasi."""

import csv
import json
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

from export import build_package

QA = Path(__file__).resolve().parent
ROOT = QA.parent
DATA = ROOT / "data"
OUT = ROOT / "output" / "SiapEUDR-K04"


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def demo_inputs(days=5, strategy="INCLUSIVE", *, results=None, snapshot=None):
    """Gantikan pembacaan transaksi alokasi backend dengan data uji lokal."""
    if snapshot is None:
        snapshot = read(QA / "contoh-snapshot-k03.json")
    if results is None:
        results = read(QA / "hasil-k03.json")["snapshots"]
    plan = next(p for p in results[f"day_{days}"]["plans"] if strategy in p["strategies"])
    order = snapshot["order"]
    start = date.fromisoformat(order["start_on"])
    due = start + timedelta(days=days-1)
    if plan["solver_status"] not in {"OPTIMAL", "FEASIBLE"} or plan["kg"] != order["target_kg"]:
        raise ValueError("Hasil K03 tidak dapat dialokasikan")
    with (DATA / "stok-demo.csv").open(encoding="utf-8-sig", newline="") as f:
        stock = {r["lot_code"]: r for r in csv.DictReader(f)}
    lots = {r["lot_id"]: r for r in snapshot["lots"]}
    key = f"{days}-{strategy[:3]}"
    allocation = dict(order, due_on=due.isoformat(), simulation=True, status="ACTIVE",
                      order_id="sim-order-" + key, order_code="GYO-2612-01",
                      allocation_id="sim-alloc-" + key, allocation_code="AL-" + key,
                      approval_id="sim-g2-" + key, allocation_version=1, revision=1,
                      origin="Aceh Tengah, Aceh", items=[])
    for lot_id in plan["lot_ids"]:
        lot = lots[lot_id]
        raw = stock[lot["lot_code"]]
        if (raw["plot_code"], raw["farmer_code"], int(raw["kg"])) != (
                lot["plot_id"], lot["farmer_id"], lot["kg"]):
            raise ValueError("Stok CSV dan snapshot K03 berbeda")
        allocation["items"].append(dict(
            lot, plot_code=raw["plot_code"], farmer_code=raw["farmer_code"],
            harvest_date=raw["harvest_date"], risk_flag=raw["risk_flag"],
            active_allocation_id=allocation["allocation_id"],
            lot_version=plan["lot_versions"][lot_id], current_version=lot["lot_version"]))

    history = [
        ("08:05", "MANAGER", "ORDER_CONFIRMED"),
        ("08:15", "MANAGER", "G1_REJECTED"),
        ("08:20", "MANAGER", "G1_FIELD_APPROVED"),
        ("09:10", "FIELD", "EVIDENCE_RECEIVED"),
        ("09:30", "MANAGER", "EVIDENCE_ACCEPTED"),
        ("09:32", "SYSTEM", "REPLANNED"),
        ("09:45", "MANAGER", "G2_APPROVED"),
    ]
    audit = [dict(at=f"{start}T{time}:00+07:00", role=role, action=action,
                  order_id=allocation["order_id"], order_version=order["order_version"])
             for time, role, action in history]
    audit[-1].update({k: allocation[k] for k in ("allocation_id", "approval_id", "allocation_version")})
    return allocation, read(DATA / "kebun-demo.geojson"), audit


def save_example(package, out=OUT):
    """Tulis hanya contoh lokal. Manifest terakhir menandakan kedua berkas sudah ada."""
    manifest = package["manifest"]
    out.mkdir(parents=True, exist_ok=True)
    names = ("ringkasan.pdf", "kebun.geojson")
    if set(package["files"]) != set(names):
        raise ValueError("Dua berkas contoh K04 harus lengkap")
    # Buat di folder keluaran agar berkas mewarisi izin baca folder di Windows.
    key = uuid4().hex
    staged = {n: out / f".{key}-{n}.tmp" for n in (*names, "manifest.json")}
    try:
        for name in names:
            staged[name].write_bytes(package["files"][name])
        staged["manifest.json"].write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        (out / "manifest.json").unlink(missing_ok=True)
        for name, temp in staged.items():
            temp.replace(out / name)
    finally:
        for temp in staged.values():
            temp.unlink(missing_ok=True)


if __name__ == "__main__":
    preview = build_package(*demo_inputs())
    save_example(preview)
    m = preview["manifest"]
    print(preview["status"], m["target_kg"], "kg,", m["lot_count"], "lot,",
          m["plot_count"], "kebun,", m["farmer_count"], "petani,", "siap", m["ready_on"])
    print(OUT)

"""Bantuan keputusan untuk backend. Tidak mengubah stok atau menjalankan izin."""

from .lots import _candidates, _day, _positive, _text


def prioritize_evidence(order, lots):
    """Kelompokkan bukti yang mungkin dilengkapi menjadi satu usulan per petani.

    Simulasi kelayakan hanya dipakai untuk menyaring calon tindak lanjut.
    Snapshot asli tetap memuat MISSING sampai bukti ditinjau pengurus.
    """
    start, due = _day(order, "start_on"), _day(order, "due_on")
    if due < start:
        raise ValueError("Rentang tanggal tidak valid")
    prospects = []
    for item in lots:
        if (item.get("evidence_state") == "MISSING" and item.get("geo_status") == "CLEAR"
                and item.get("physically_separate") is True and item.get("eligible") is False):
            prospects.append(dict(item, evidence_state="COMPLETE", eligible=True))
    candidates, _ = _candidates(order, prospects, start, due)
    cases = {}
    for row in candidates:
        deadline = min(due, _day(row, "evidence_due_on")) if "evidence_due_on" in row else due
        if deadline < start:
            continue
        key = row["farmer_id"]
        case = cases.setdefault(key, {"farmer_id":key, "lot_ids":[], "potential_kg":0,
                                      "due_on":deadline.isoformat()})
        case["lot_ids"].append(row["lot_id"])
        case["potential_kg"] += row["kg"]
        case["due_on"] = min(case["due_on"], deadline.isoformat())
    return sorted(cases.values(), key=lambda c: (c["due_on"], -c["potential_kg"], c["farmer_id"]))


def check_plan(order, lots, proposal, strategy):
    """Tolak usulan lama sebelum G2. Server tetap wajib mengunci stok secara atomik."""
    if (_text(order, "snapshot_id") != proposal.get("snapshot_id")
            or _positive(order, "order_version") != proposal.get("order_version")):
        raise ValueError("STALE_PLAN")
    plan = next((p for p in proposal["plans"] if strategy in p["strategies"]), None)
    if plan is None or plan["solver_status"] not in ("OPTIMAL", "FEASIBLE"):
        raise ValueError("NO_PLAN")
    candidates, _ = _candidates(order, lots, _day(order,"start_on"), _day(order,"due_on"))
    ids = set(plan["lot_ids"])
    chosen = [r for r in candidates if r["lot_id"] in ids]
    if (len(ids) != len(plan["lot_ids"]) or len(chosen) != len(ids)
            or {r["lot_id"]:r["lot_version"] for r in chosen} != plan["lot_versions"]
            or sum(r["kg"] for r in chosen) != _positive(order,"target_kg")
            or plan["kg"] != order["target_kg"]
            or sum(r["cost"] for r in chosen) != plan["cost_idr"]
            or plan["cost_idr"] > _positive(order,"budget_idr")
            or len({r["farmer_id"] for r in chosen}) != plan["farmer_count"]
            or max(r["day"] for r in chosen).isoformat() != plan["ready_on"]
            or (strategy == "BALANCED" and plan["ready_on"] >= order["due_on"])):
        raise ValueError("STALE_PLAN")
    return plan

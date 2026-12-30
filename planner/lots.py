"""Perencanaan lot utuh pada satu snapshot stok yang disediakan backend."""

from bisect import insort
from collections import Counter
from datetime import date
from math import isfinite
from time import perf_counter


STRATEGIES = {
    "FAST": "Hari siap paling awal, lalu biaya terendah dan petani terbanyak.",
    "BALANCED": "Cadangan minimal satu hari, lalu biaya, jumlah petani, dan tanggal siap.",
    "INCLUSIVE": "Petani terbanyak, lalu biaya terendah dan hari siap paling awal.",
}


def _text(record, key):
    value = record.get(key)
    if not isinstance(value, str) or not value or value.strip() != value:
        raise ValueError(f"{key} harus berupa teks nonkosong tanpa spasi di tepi")
    return value


def _positive(record, key):
    value = record.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{key} harus bilangan bulat positif")
    return value


def _day(record, key):
    value = _text(record, key)
    try:
        parsed = date.fromisoformat(value)
        if parsed.isoformat() == value:
            return parsed
    except ValueError:
        pass
    raise ValueError(f"{key} harus berupa tanggal YYYY-MM-DD")


def _candidates(order, lots, start, due):
    ids, codes = set(), set()
    skipped = Counter()
    candidates = []
    for row in lots:
        uid, code = _text(row, "lot_id"), _text(row, "lot_code")
        if uid in ids or code in codes:
            raise ValueError(f"Identitas lot ganda: {code} / {uid}")
        ids.add(uid)
        codes.add(code)
        _text(row, "farmer_id")
        _text(row, "plot_id")
        kg = _positive(row, "kg")
        price = _positive(row, "price_idr_kg")
        version = _positive(row, "lot_version")
        ready = max(_day(row, "ready_on"), start)
        if not isinstance(row.get("eligible"), bool):
            raise ValueError(f"eligible pada {code} harus boolean")
        if "current_version" in row and _positive(row, "current_version") != version:
            reason = "STALE_VERSION"
        elif row.get("active_allocation_id") or row.get("reserved_ref"):
            reason = "ALLOCATED"
        elif row.get("physically_separate", not order.get("replacement", False)) is not True:
            reason = "NOT_SEPARATE"
        elif (not row["eligible"] or row.get("hold_reason")
              or row.get("geo_status", "CLEAR") != "CLEAR"
              or row.get("risk_flag", "CLEAR") != "CLEAR"
              or row.get("evidence_state", "COMPLETE") != "COMPLETE"):
            reason = "NOT_ELIGIBLE"
        elif any(row.get(k, order[k]) != order[k] for k in ("commodity", "grade")):
            reason = "PRODUCT_MISMATCH"
        elif ready > due:
            reason = "AFTER_DEADLINE"
        else:
            candidates.append(dict(row, day=ready, cost=kg * price))
            continue
        skipped[reason] += kg
    return sorted(candidates, key=lambda r: r["lot_code"]), skipped


def _blocked_masks(excluded_sets, bits):
    if isinstance(excluded_sets, (str, bytes, dict)) or excluded_sets is None:
        raise ValueError("excluded_sets harus berupa daftar kombinasi lot_id")
    blocked = set()
    for group in excluded_sets:
        if not isinstance(group, (list, tuple, set, frozenset)) or not group:
            raise ValueError("Setiap penolakan harus berupa kumpulan lot_id nonkosong")
        if any(not isinstance(uid, str) or not uid.strip() for uid in group):
            raise ValueError("Gunakan lot_id berupa teks pada excluded_sets")
        # Jika satu lot tidak lagi tersedia, susunan lama mustahil terulang.
        if all(uid in bits for uid in group):
            blocked.add(sum(bits[uid] for uid in set(group)))
    return blocked


def _search(candidates, target, budget, start, due, blocked, deadline):
    """DP per petani. Simpan posisi terbaik per strategi selama pencarian."""
    best = {}
    cheapest = None
    rejected = False
    limit = len(blocked) + 1
    # Kunci: berat, petani unik, hari siap terakhir, pemilik saat ini sudah dihitung.
    # Nilai: pasangan (biaya, bit lot terpilih) terurut, terbaik lebih dahulu.
    states = {(0, 0, start, False): [(0, 0)]}
    items = sorted(candidates, key=lambda r: r["farmer_id"])
    remaining = sum(row["kg"] for row in items)

    def consider(day, cost, count, mask):
        nonlocal cheapest, rejected
        cheapest = cost if cheapest is None else min(cheapest, cost)
        if cost > budget:
            return
        if mask in blocked:
            rejected = True
            return
        scores = {"FAST": (day, cost, -count), "INCLUSIVE": (-count, cost, day)}
        if day < due:
            scores["BALANCED"] = (cost, -count, day)
        for name, score in scores.items():
            rank = (*score, mask)
            if name not in best or rank < best[name][0]:
                best[name] = rank, mask

    for i, row in enumerate(items):
        remaining -= row["kg"]
        same_next = i+1 < len(items) and items[i+1]["farmer_id"] == row["farmer_id"]
        following = {}
        stored = 0
        for (kg, count, day, used), options in states.items():
            for cost, mask in options:
                if perf_counter() >= deadline:
                    return best, "TIME_LIMIT"
                if stored >= 150_000:
                    return best, "STATE_LIMIT"
                for take in (True, False):
                    new_kg = kg + row["kg"] if take else kg
                    if new_kg > target or new_kg + remaining < target:
                        continue
                    new_count = count + int(take and not used)
                    new_day = max(day, row["day"]) if take else day
                    new_cost = cost + row["cost"] if take else cost
                    new_mask = mask | row["bit"] if take else mask
                    if new_kg == target:
                        consider(new_day, new_cost, new_count, new_mask)
                        continue
                    key = new_kg, new_count, new_day, same_next and (used or take)
                    bucket = following.setdefault(key, [])
                    # Untuk kelanjutan yang sama, paling banyak len(blocked)
                    # awalan bisa ditolak. Simpan satu pilihan ekstra.
                    insort(bucket, (new_cost, new_mask))
                    if len(bucket) > limit:
                        bucket.pop()
                    else:
                        stored += 1
        states = following
        if not states:
            break
    if best:
        return best, None
    if rejected:
        return best, "ALL_EXCLUDED"
    if cheapest is not None:
        return best, "BUDGET_EXCEEDED"
    return best, "NO_EXACT_WEIGHT"


def plan_lots(order, lots, excluded_sets=(), *, timeout_s=3.0):
    """Hitung ketiga strategi. Input dan keluaran menggunakan tipe data JSON.

    excluded_sets berisi kombinasi lot_id lengkap yang ditolak pada revisi ini.
    Durasi dibagi ketiga strategi. Fungsi ini tidak mereservasi stok.
    """
    t0 = perf_counter()
    if (isinstance(timeout_s, bool) or not isinstance(timeout_s, (int, float))
            or not isfinite(timeout_s) or timeout_s < 0):
        raise ValueError("timeout_s harus angka nonnegatif dan terbatas")
    target, budget = _positive(order, "target_kg"), _positive(order, "budget_idr")
    start, due = _day(order, "start_on"), _day(order, "due_on")
    priority = _text(order, "priority")
    if start > due or priority not in STRATEGIES:
        raise ValueError("Rentang tanggal atau prioritas tidak valid")
    for key in ("commodity", "grade"):
        _text(order, key)
    candidates, skipped = _candidates(order, lots, start, due)
    # Bit tinggi untuk kode terkecil. Jika seri, sisihkan kode terkecil dahulu.
    for i, row in enumerate(candidates):
        row["bit"] = 1 << (len(candidates) - i - 1)
    blocked = _blocked_masks(excluded_sets, {r["lot_id"]: r["bit"] for r in candidates})
    available = sum(row["kg"] for row in candidates)
    shortage = max(0, target - available)
    if shortage:
        best = {}
        reason = "DEADLINE" if skipped["AFTER_DEADLINE"] >= shortage else "INSUFFICIENT_STOCK"
    else:
        best, reason = _search(candidates, target, budget, start, due, blocked, t0+timeout_s)

    limited = reason in ("TIME_LIMIT", "STATE_LIMIT")
    if limited:
        status = "FEASIBLE" if best else "UNKNOWN"
    else:
        status = "OPTIMAL" if best else "INFEASIBLE"
    plans, outcomes = {}, {}
    for name in STRATEGIES:
        if name not in best:
            outcomes[name] = {"status": "UNKNOWN" if limited else "INFEASIBLE",
                              "reason": reason or "NO_RESERVE_DAY"}
            continue
        mask = best[name][1]
        outcomes[name] = {"status": status, "reason": reason}
        if mask not in plans:
            selected = [r for r in candidates if mask & r["bit"]]
            kg = sum(r["kg"] for r in selected)
            cost = sum(r["cost"] for r in selected)
            if kg != target or cost > budget or mask in blocked:
                raise RuntimeError("Pemeriksaan hasil pemilihan lot gagal")
            plans[mask] = {
                "strategies": [], "reasons": [], "solver_status": status,
                "lot_ids": [r["lot_id"] for r in selected],
                "lot_versions": {r["lot_id"]: r["lot_version"] for r in selected},
                "kg": kg,
                "cost_idr": cost,
                "farmer_count": len({r["farmer_id"] for r in selected}),
                "ready_on": max(r["day"] for r in selected).isoformat(),
            }
        plans[mask]["strategies"].append(name)
        plans[mask]["reasons"].append(("Tujuan pencarian: " if limited else "") + STRATEGIES[name])
    result = {
        "solver_status": status, "reason": reason, "by_strategy": outcomes,
        "available_kg": available, "shortfall_kg": shortage, "skipped_kg": dict(skipped),
        "plans": sorted(plans.values(), key=lambda p: priority not in p["strategies"]),
        "elapsed_ms": round((perf_counter()-t0)*1000, 3),
    }
    for key in ("snapshot_id", "order_version"):
        if key in order:
            result[key] = order[key]
    return result

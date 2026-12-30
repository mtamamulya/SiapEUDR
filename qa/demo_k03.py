"""Uji kontrak K03 dengan data sintetis. Jalankan dari root: python -m qa.demo_k03"""

import json
from datetime import date, timedelta
from pathlib import Path

from planner import plan_lots
from qa.validasi_demo import DEFAULT, audit_inputs, check, rows


def snapshot():
    """Pengganti snapshot API untuk pengujian lokal saja."""
    order, raw, geo, _, _ = audit_inputs(DEFAULT)
    start = date.fromisoformat(order["start_on"])
    lots = []
    for code, r in raw.items():
        lots.append({
            "lot_id": code, "lot_code": code, "farmer_id": r["farmer_code"],
            "plot_id": r["plot_code"], "commodity": r["commodity"], "grade": r["grade"],
            "kg": r["kg"], "price_idr_kg": r["price_idr_kg"],
            "ready_on": (start + timedelta(days=r["ready_day"]-1)).isoformat(),
            "lot_version": 1, "eligible": r["bucket"] == "ready",
            "evidence_state": r["evidence_state"], "reserved_ref": r["reserved_ref"],
            "geo_status": geo[r["plot_code"]][1],
            "physically_separate": True, "risk_flag": r["risk_flag"],
        })
    return order, lots


def accept(lots, codes):
    """Simulasikan penerimaan bukti, tanpa mengubah data awal atau melepas lot tertahan."""
    return [
        dict(r, evidence_state="COMPLETE", lot_version=r["lot_version"]+1,
             eligible=r["geo_status"] == "CLEAR" and not r["reserved_ref"])
        if r["lot_id"] in codes and r["evidence_state"] == "MISSING" else dict(r)
        for r in lots
    ]


def run():
    order, lots = snapshot()
    missing = {r["lot_id"] for r in lots if r["evidence_state"] == "MISSING"}
    partial = accept(lots, {"L085", "L086", "L087", "L088"})
    full = accept(lots, missing)
    start = date.fromisoformat(order["start_on"])
    earlier = dict(order, due_on=(start+timedelta(days=3)).isoformat())
    results = {
        "initial": plan_lots(order, lots),
        "partial": plan_lots(order, partial),
        "day_5": plan_lots(order, full),
        "day_4": plan_lots(earlier, full),
    }
    for key, kg in (("initial", 8500), ("partial", 9500)):
        result = results[key]
        check(result["available_kg"] == kg and result["shortfall_kg"] == 10000-kg, key)
        check(result["solver_status"] == "INFEASIBLE" and not result["plans"], key)

    # Hanya sesudah pemanggilan planner, bandingkan dengan angka acuan independen.
    refs = {(int(r["deadline_day"]), r["strategy"]): r for r in rows(DEFAULT/"qa/hasil-acuan.csv")}
    eligible = {r["lot_id"]: r for r in full if r["eligible"]}
    cases = []
    for due in (5, 4):
        result = results[f"day_{due}"]
        check(result["solver_status"] == "OPTIMAL", f"Hasil belum optimal untuk {due} hari")
        check(len(result["plans"]) == (3 if due == 5 else 2), "Opsi identik belum digabung")
        for plan in result["plans"]:
            ids = set(plan["lot_ids"])
            check(len(ids) == len(plan["lot_ids"]) and ids <= eligible.keys(), "Lot tidak sah")
            check(sum(eligible[k]["kg"] for k in ids) == order["target_kg"], "Volume aktual")
            actual_cost = sum(eligible[k]["kg"]*eligible[k]["price_idr_kg"] for k in ids)
            check(actual_cost == plan["cost_idr"] <= order["budget_idr"], "Biaya aktual")
            ready_day = (date.fromisoformat(plan["ready_on"]) - start).days + 1
            for strategy in plan["strategies"]:
                ref = refs.pop((due, strategy))
                actual = dict(kg=plan["kg"], farmer_count=plan["farmer_count"],
                              cost_idr=plan["cost_idr"], ready_day=ready_day,
                              recovered_farmers_in_plan=len(ids & missing),
                              recovered_kg_in_plan=sum(eligible[k]["kg"] for k in ids & missing))
                check(all(int(ref[k]) == v for k, v in actual.items()), f"{due} {strategy}: {actual}")
                omitted = sorted(eligible.keys()-ids)
                check(omitted == ref["excluded_from_L001_to_L090"].split(), "Pemutus seri berbeda")
                cases.append(dict(deadline_day=due, strategy=strategy, omitted=omitted, **actual))
    check(not refs and len(cases) == 6, "Acuan belum diperiksa seluruhnya")
    return results, cases


if __name__ == "__main__":
    results, cases = run()
    report = {"scope": "Uji lokal K03 pada data sintetis SiapEUDR v1.2",
              "matched": cases, "snapshots": results}
    Path(__file__).with_name("hasil-k03.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")
    for name, result in results.items():
        print(name, result["solver_status"], result["available_kg"], "kg,", result["elapsed_ms"], "ms")
    for case in cases:
        print(case)

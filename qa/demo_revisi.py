"""Ulang skenario penguatan dari data bersih. Aksi agen dan G1/G2 hanya simulasi."""

from datetime import date, timedelta
import json

from export import build_package
from planner import check_plan, plan_lots, prioritize_evidence
from qa.demo_k03 import accept, snapshot
from qa.demo_k04 import ROOT, demo_inputs, save_example
from qa.validasi_demo import check

OUT = ROOT/"output/SiapEUDR-Revisi"


def summary(result, plan):
    return {"versi":result["order_version"], "kg_siap":result["available_kg"],
            "strategi":plan["strategies"], "kg":plan["kg"], "petani":plan["farmer_count"],
            "biaya_idr":plan["cost_idr"], "siap":plan["ready_on"]}


def run():
    order, original = snapshot()
    order = dict(order, order_version=1, snapshot_id="sim-awal")
    start = plan_lots(order, original)
    tasks = prioritize_evidence(order, original)
    missing = {lot for case in tasks for lot in case["lot_ids"]}
    check(len(tasks)==6 and start["shortfall_kg"]==1500, "Kondisi awal berubah")
    # Urutan jawaban petani tidak harus sama dengan prioritas daftar tugas.
    part = accept(original, {"L085","L086","L087","L088"})
    pending = plan_lots(dict(order,snapshot_id="sim-empat"), part)
    check(not pending["plans"] and pending["shortfall_kg"]==500, "Pesanan harus tetap terbuka")
    full = accept(original, missing)
    first = dict(order, snapshot_id="sim-lengkap")
    plans = plan_lots(first, full)
    old = check_plan(first, full, plans, "INCLUSIVE")
    due = date.fromisoformat(order["due_on"]) - timedelta(days=1)
    revised = dict(first, order_version=2, due_on=due.isoformat(), snapshot_id="sim-cadangan",
                   replacement=True)
    try:
        check_plan(revised, full, plans, "INCLUSIVE")
    except ValueError as exc:
        if str(exc) != "STALE_PLAN":
            raise
    else:
        raise AssertionError("Usulan lama diterima setelah revisi")

    result = plan_lots(revised, full)
    new = check_plan(revised, full, result, "INCLUSIVE")
    selected = set(new["lot_ids"])
    check("L079" not in selected and result["available_kg"]==10150, "Filter tenggat gagal")
    a, plots, audit = demo_inputs(4, results={"day_4":result},
                                   snapshot={"order":revised, "lots":full})
    # Satu pesanan, dua versi. Belum pernah ada alokasi pada versi pertama.
    for event in audit[:-2]:
        event["order_version"] = first["order_version"]
    audit.insert(3, dict(audit[2], role="FIELD", action="LOCATION_REVIEW",
                         at=f'{order["start_on"]}T08:35:00+07:00'))
    audit.insert(-2,dict(audit[0], order_version=revised["order_version"],action="RESERVE_DAY",
                         at=f'{order["start_on"]}T09:31:00+07:00'))
    package = build_package(a,plots,audit)
    check(package["status"]=="PREVIEW" and package["manifest"]["order_version"]==2, "Pratinjau salah")
    gained = [r for r in full if r["lot_id"] in missing]
    allocated = [r for r in gained if r["lot_id"] in selected]
    old_ids = set(old["lot_ids"])
    story = {
        "cakupan":"Data sintetis. Tugas, balasan, tinjauan dan G2 disimulasikan. G3 belum diberikan.",
        "awal_kg": start["available_kg"], "kurang_awal_kg":start["shortfall_kg"],
        "draf_tugas":tasks, "kg_setelah_empat":pending["available_kg"],
        "kurang_setelah_empat_kg":pending["shortfall_kg"],
        "kg_pulih":sum(r["kg"] for r in gained),
        "petani_pulih":len({r["farmer_id"] for r in gained}),
        "lima_hari":summary(plans,old),"empat_hari":summary(result,new),
        "lot_keluar":sorted(old_ids-selected),"lot_masuk":sorted(selected-old_ids),
        "selisih_biaya_idr":new["cost_idr"]-old["cost_idr"],
        "selisih_petani":new["farmer_count"]-old["farmer_count"],
        "kg_pulih_teralokasi":sum(r["kg"] for r in allocated),
        "petani_pulih_teralokasi":len({r["farmer_id"] for r in allocated}),
        "usulan_lama":"STALE_PLAN","status_paket":package["status"],
    }
    return story, package


if __name__ == "__main__":
    report, preview = run()
    save_example(preview, OUT)
    text = json.dumps(report, ensure_ascii=False, indent=2)
    (OUT/"perubahan.json").write_text(text+"\n", encoding="utf-8")
    print(text)

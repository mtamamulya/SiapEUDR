"""Penerimaan lokal ketua dan pemeriksaan arsip K03-K04, tanpa akses API."""

import csv
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from statistics import median
from time import perf_counter

from export import build_package, files_for_download
from planner import plan_lots
from qa.demo_k03 import accept, snapshot
from qa.demo_k04 import OUT, QA, ROOT, demo_inputs, read
from qa.test_k04 import published
from qa.validasi_demo import DEFAULT, check, rows
from qa.validasi_k04 import validate


def denied(fn, error=PermissionError):
    try:
        fn()
    except error:
        return
    raise AssertionError("Tindakan yang seharusnya ditolak berhasil")


def acceptance():
    audited = validate()
    cases = {}
    order, stock = snapshot()
    missing = {r["lot_id"] for r in stock if r["evidence_state"] == "MISSING"}
    four = {"L085", "L086", "L087", "L088"}
    pending = [dict(r, evidence_state="PENDING", eligible=False) if r["lot_id"] in four else r
               for r in stock]
    before = plan_lots(order, pending)
    after = plan_lots(order, accept(stock, four))
    check((before["available_kg"], after["available_kg"], after["shortfall_kg"]) == (8500,9500,500)
          and not before["plans"] and not after["plans"], "T04")
    cases["T04"] = "Unggahan disimulasikan. Menunggu tinjauan 8.500 kg, empat diterima 9.500 kg. Kurang 500 kg, tanpa rencana. Uji tombol dan transaksi G2 masih diperlukan."

    current = accept(stock, missing)
    ok = {r["lot_id"] for r in current if r["eligible"] and not r["reserved_ref"]
          and r["geo_status"] == "CLEAR" and r["evidence_state"] == "COMPLETE"}
    plans = plan_lots(order, current)
    check(plans["available_kg"] == 10300 and len(plans["plans"]) == 3 and
          all(set(p["lot_ids"]) <= ok and p["kg"] == 10000 for p in plans["plans"]), "T05")
    cases["T05"] = "Enam bukti diterima secara lokal. Tiga strategi lima hari memenuhi 10.000 kg dari 10.300 kg. Semua label pada kedua tenggat cocok dengan acuan. Tidak ada lot ditahan atau terpakai."

    pair = {"L088", "L089"}
    joined = [dict(r, farmer_id="F088") if r["lot_id"] in pair else r for r in current]
    result = plan_lots(order, joined)
    choice = next(p for p in result["plans"] if "INCLUSIVE" in p["strategies"])
    check(pair <= set(choice["lot_ids"]) and choice["farmer_count"] == 88
          and len(choice["lot_ids"]) == 89 and choice["kg"] == 10000, "T07")
    cases["T07"] = "L088 dan L089 pada F088. INCLUSIVE menghitung 89 lot, 88 petani unik dan 10.000 kg. Salinan uji terpisah."

    package = build_package(*demo_inputs())
    saved, g3, state = published(package)
    denied(lambda: files_for_download(package, dict(g3, status="REJECTED"), state))
    denied(lambda: files_for_download(saved, dict(g3, status="REJECTED"), state))
    denied(lambda: files_for_download(saved, g3, dict(state, checks_current=False)))
    a, plots, audit = demo_inputs()
    a["items"][0]["evidence_state"] = "MISSING"
    denied(lambda: build_package(a, plots, audit), ValueError)
    cases["T09"] = "G3 ditolak atau pemeriksaan usang memblokir unduh. Hilangnya bukti memblokir ekspor ulang. Uji sesi dan pembatalan izin di server masih diperlukan."

    second = build_package(*demo_inputs())
    files = files_for_download(saved, g3, state)
    check(second == package and files == files_for_download(saved, g3, state), "T12")
    check(all((OUT/name).read_bytes() == blob for name, blob in files.items()), "Berkas K04 berbeda")
    cases["T12"] = "Dua pembuatan dan dua pembacaan simulasi identik dengan revisi 1. PDF dan GeoJSON berisi 89 lot, 10.000 kg. Keunikan penerbitan di database belum diuji."

    impossible = dict(order, target_kg=15000)
    original = deepcopy(impossible)
    fail = plan_lots(impossible, current)
    check(impossible == original and fail["solver_status"] == "INFEASIBLE" and not fail["plans"]
          and fail["shortfall_kg"] == 4700 and fail["reason"] == "INSUFFICIENT_STOCK", "T24")
    a, plots, audit = demo_inputs()
    a.update(target_kg=impossible["target_kg"])
    denied(lambda: build_package(a, plots, audit), ValueError)
    cases["T24"] = "Target 15.000 kg tetap. Kurang 4.700 kg, INSUFFICIENT_STOCK, tanpa rencana. Alokasi 10.000 kg gagal diekspor untuk target ini. Uji API G2 dan G3 masih diperlukan."
    return audited, cases


def benchmark():
    # Waktu mesin saja, tanpa unggah, sesi, jaringan, model, atau pengguna.
    durations = {k: [] for k in ("K03_3_strategi", "K04_2_berkas_dan_validasi")}
    for _ in range(3):
        payload = read(QA / "contoh-snapshot-k03.json")
        t = perf_counter()
        result = plan_lots(**payload)
        durations["K03_3_strategi"].append(round((perf_counter()-t)*1000, 3))
        check(len(result["plans"]) == 3, "Rencana benchmark")
        inputs = demo_inputs(results={"day_5": result})
        t = perf_counter()
        package = build_package(*inputs)
        durations["K04_2_berkas_dan_validasi"].append(round((perf_counter()-t)*1000, 3))
        check(package["manifest"] == read(OUT/"manifest.json"), "Manifest benchmark")
    return {k: {"ms": v, "median_ms": median(v)} for k,v in durations.items()}


def register(cases, path):
    # Simpan hasil anggota lain dan catatan integrasi yang telah diisi tim.
    entries = rows(path if path.exists() else QA / "templates/uji-penerimaan.csv")
    check(len(entries) == 24 and {r["ID"] for r in entries} == {f"T{i:02}" for i in range(1,25)},
          "Format lembar penerimaan berubah")
    for entry in entries:
        key = entry["ID"]
        if key in cases and (entry["Status"] == "Belum diuji" or
                             (entry["Status"] == "Uji lokal" and
                              entry["Bukti"] == f"qa/hasil-k05.json > kasus > {key}")):
            entry.update({"Status":"Uji lokal", "Hasil aktual":cases[key],
                          "Bukti":f"qa/hasil-k05.json > kasus > {key}"})
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(entries[0]))
        w.writeheader()
        w.writerows(entries)


if __name__ == "__main__":
    data, cases = acceptance()
    sources = [QA/"hasil-k03.json", QA/"hasil-k04.json", OUT/"ringkasan.pdf", OUT/"kebun.geojson",
               OUT/"manifest.json", DEFAULT/"data/stok-demo.csv", DEFAULT/"data/kebun-demo.geojson"]
    check(data == read(QA/"hasil-k04.json"), "Ringkasan K04 berbeda dari hasil terbaru")
    report = dict(waktu_wib=datetime.now(timezone(timedelta(hours=7))).isoformat(timespec="seconds"),
                  cakupan="Modul lokal dengan data sintetis. Tanpa agen, UI, transaksi atau peserta.",
                  kasus=cases, k03_k04=data, waktu_komputasi=benchmark(),
                  sha256={p.relative_to(ROOT).as_posix():sha256(p.read_bytes()).hexdigest() for p in sources})
    (QA/"hasil-k05.json").write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    register(cases, QA/"uji-penerimaan.csv")
    print("Lulus lokal", ", ".join(cases))
    print(report["waktu_komputasi"])

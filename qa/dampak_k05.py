"""Rekap sembilan sesi manusia. Sel kosong tidak dihitung sebagai nol."""

import csv
import json
import math
from pathlib import Path
from statistics import median

from qa.demo_k03 import snapshot
from qa.validasi_demo import DEFAULT, audit_inputs, rows

QA = Path(__file__).resolve().parent
METHODS = ("spreadsheet", "aplikasi_tanpa_perbaikan", "aplikasi_agen")
KEYS = ("aktif_detik", "tunggu_detik", "terlewat", "alarm_palsu", "kg_pulih",
        "kg_alokasi", "kg_pulih_teralokasi", "petani_unik")
FIELDS = ("ulangan", "urutan", "metode", "penguji", "versi", "aktif_detik", "tunggu_detik",
          "lot_ditandai_awal", "lot_dipulihkan", "lot_dialokasikan", "bukti")


def schedule():
    return [(str(i+1), str(j+1), METHODS[(i+j) % 3]) for i in range(3) for j in range(3)]


def manual_input():
    """Sajikan observasi spasial dalam CSV, tanpa klasifikasi atau kunci jawaban."""
    _, _, checks, _, _ = audit_inputs(DEFAULT)
    data = DEFAULT / "data"
    stock = rows(data/"stok-demo.csv")
    plots = json.loads((data/"kebun-demo.geojson").read_text(encoding="utf-8"))
    features = {f["properties"]["plot_code"]: f for f in plots["features"]}
    for r in stock:
        plot = r["plot_code"]
        f = features[plot]
        x,y = zip(*f["geometry"]["coordinates"][0])
        area = (6371008.8**2 * math.radians(max(x)-min(x)) *
                (math.sin(math.radians(max(y)))-math.sin(math.radians(min(y)))) / 10000)
        total,valid,forest,loss,both = checks[plot][0]
        r.update(luas_surat_ha=f["properties"]["deed_ha"], luas_kotak_ha=round(area,5),
                 piksel_total=total,piksel_valid=valid,tutupan_2020=forest,
                 kehilangan_setelah_2020=loss,irisan=both)
    return stock


def codes(raw, universe):
    names = [] if raw.strip() == "-" else raw.split()
    if len(set(names)) != len(names) or set(names) - universe:
        raise ValueError("Kode lot ganda atau tidak dikenal")
    return set(names)


def summarize(entries):
    if [(e["ulangan"],e["urutan"],e["metode"]) for e in entries] != schedule():
        raise ValueError("Gunakan tiga putaran dengan urutan bergilir")
    order, lots = snapshot()
    stock = {r["lot_code"]:r for r in lots}
    ready = {k for k,r in stock.items() if r["eligible"]}
    expected = stock.keys() - ready
    repairable = {k for k,r in stock.items() if r["evidence_state"] == "MISSING"}
    grouped = {key: [] for key in METHODS}
    evidence, versions = set(), set()
    details = []
    for e in entries:
        if any(not str(e.get(k) or "").strip() for k in FIELDS):
            continue
        name = e["metode"]
        if e["bukti"].strip() in evidence:
            raise ValueError("Bukti sesi harus unik, sertakan waktu atau ID sesi")
        evidence.add(e["bukti"].strip())
        versions.add(e["versi"].strip())
        active, wait = (float(e[k]) for k in KEYS[:2])
        if not (math.isfinite(active) and math.isfinite(wait) and active > 0 and wait >= 0):
            raise ValueError("Durasi tidak valid")
        flagged, recovered, allocated = (codes(e[k], stock.keys()) for k in FIELDS[7:10])
        if not recovered <= repairable or (name == METHODS[1] and recovered):
            raise ValueError("Perbaikan tidak sesuai skenario")
        def kg(items):
            return sum(stock[k]["kg"] for k in items)
        cost = sum(stock[k]["kg"]*stock[k]["price_idr_kg"] for k in allocated)
        if allocated and (not allocated <= ready | recovered or kg(allocated) != order["target_kg"]
                          or cost > order["budget_idr"] or
                          any(stock[k]["ready_on"] > order["due_on"] for k in allocated)):
            raise ValueError("Klaim alokasi tidak sah. Catat kegagalan di bukti dan isi '-' jika tidak ada alokasi sah")
        values = [active, wait, len(expected-flagged), len(flagged-expected), kg(recovered),
                  kg(allocated), kg(recovered & allocated), len({stock[k]["farmer_id"] for k in allocated})]
        grouped[name].append(values)
        details.append({"metode":name, "ulangan":e["ulangan"], "bukti":e["bukti"], **dict(zip(KEYS,values))})
    if len(versions) > 1:
        raise ValueError("Versi skenario atau rilis berbeda antarsesi")
    return {"sesi_lengkap":len(details), "diperlukan":9, "rincian":details,
            "median":{k: dict(zip(KEYS, map(median, zip(*v)))) if len(v)==3 else None
                      for k,v in grouped.items()}}


if __name__ == "__main__":
    material = QA/"stok-uji-manual.csv"
    if not material.exists():
        records = manual_input()
        with material.open("x", newline="",encoding="utf-8-sig") as f:
            w=csv.DictWriter(f,fieldnames=list(records[0]))
            w.writeheader()
            w.writerows(records)
    source = QA / "sesi-dampak.csv"
    if not source.exists():
        with source.open("x", newline="", encoding="utf-8-sig") as f:
            writer = csv.writer(f)
            writer.writerow(FIELDS)
            for row in schedule():
                writer.writerow([*row, *([""] * (len(FIELDS)-3))])
    with source.open(encoding="utf-8-sig", newline="") as f:
        report = summarize(list(csv.DictReader(f)))
    (QA/"dampak-k05.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf-8")
    print(report["sesi_lengkap"], "dari 9 sesi lengkap", report["median"])

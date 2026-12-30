"""Pemeriksaan independen data sintetis SiapEUDR v1.2. Tidak dipakai oleh aplikasi."""

import argparse
import csv
import json
import math
from collections import Counter
from datetime import date, timedelta
from itertools import combinations
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT


def check(ok, message):
    if not ok:
        raise ValueError(message)


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def unique(items, field):
    result = {}
    for item in items:
        key = item[field].strip()
        check(key and key not in result, f"{field} kosong atau duplikat: {key}")
        result[key] = item
    return result


def grid(image):
    tags = image.tag_v2
    check(tags[34735][15] == 4326 and str(tags[42113]) == "255", "CRS atau NoData berbeda")
    return tags[33922][3:5], tags[33550][:2], image.size


def inspect_fixture(feature, lot, forest, loss):
    """Khusus kotak sejajar piksel dalam fixture. Bukan analisis kebun nyata."""
    code = lot["plot_code"]
    geom = feature["geometry"]
    check(geom["type"] == "Polygon" and len(geom["coordinates"]) == 1, code)
    ring = geom["coordinates"][0]
    check(len(ring) == 5 and ring[0] == ring[-1], f"Cincin rusak {code}")
    x, y = zip(*ring)
    left, right, bottom, top = min(x), max(x), min(y), max(y)
    check(len(set(x)) == len(set(y)) == 2 and len(set(map(tuple, ring))) == 4
          and all((a[0] == b[0]) != (a[1] == b[1]) for a, b in zip(ring, ring[1:])),
          f"Bentuk kontrol berubah {code}")
    check(-180 <= left < float(lot["lon"]) < right <= 180
          and -90 <= bottom < float(lot["lat"]) < top <= 90, f"Titik di luar {code}")
    (x0, y0), (dx, dy), (w, h) = grid(forest)
    raw = ((left-x0)/dx, (y0-top)/dy, (right-x0)/dx, (y0-bottom)/dy)
    box = tuple(round(v) for v in raw)
    check(all(abs(a-b) < 1e-6 for a, b in zip(raw, box))
          and 0 <= box[0] < box[2] <= w and 0 <= box[1] < box[3] <= h, code)
    pixels = list(zip(forest.crop(box).tobytes(), loss.crop(box).tobytes()))
    valid = [(a, b) for a, b in pixels if 255 not in (a, b)]
    check(all(a in (0, 1) and b in (0, 20, 22, 23) for a, b in valid), code)
    counts = [len(pixels), len(valid), sum(a == 1 for a, _ in valid),
              sum(b > 20 for _, b in valid), sum(a == 1 and b > 20 for a, b in valid)]
    # Pendekatan luas bola cukup untuk memeriksa ambang 10% pada kotak sintetis.
    area = (6371008.8**2 * math.radians(right-left)
            * (math.sin(math.radians(top)) - math.sin(math.radians(bottom))) / 10000)
    deed = float(feature["properties"]["deed_ha"])
    check(deed > 0 and math.isfinite(deed), code)
    status = "CLEAR"
    if counts[1] < counts[0]:
        status = "UNKNOWN"
    elif counts[2] or counts[3] or abs(area-deed) / deed > 0.10:
        status = "REVIEW"
    return counts, status


def audit_inputs(folder):
    data = folder / "data"
    order = json.loads((folder / "contoh-integrasi.json").read_text(encoding="utf-8-sig"))["create_order"]
    lots = unique(rows(data / "stok-demo.csv"), "lot_code")
    fc = json.loads((data / "kebun-demo.geojson").read_text(encoding="utf-8"))
    features = fc["features"]
    plots = {f["properties"]["plot_code"]: f for f in features}
    check(len(features) == len(plots) == len(lots) == 100, "Jumlah kebun atau lot tidak cocok")
    check(set(plots) == {r["plot_code"] for r in lots.values()}, "Relasi stok dan kebun tidak lengkap")
    farmers = {r["farmer_code"].strip() for r in lots.values()}
    check(len(farmers) == 100 and "" not in farmers, "Identitas petani pada data awal tidak cocok")
    history = rows(data / "riwayat-panen.csv")
    check(Counter((r["plot_code"], r["season"]) for r in history) ==
          Counter((code, season) for code in plots for season in ("2024", "2025")),
          "Relasi tahun panen tidak cocok")
    check(all(int(r["kg"]) > 0 for r in history), "Berat panen tidak valid")
    replies = unique(rows(data / "balasan.csv"), "id")
    check({f"R{i:02}" for i in range(1,7)} <= replies.keys() and all(r["plot_code"] in plots and r["balasan"].strip()
          for r in replies.values()), "Sampel balasan tidak lengkap")
    geo = {}
    kg, n = Counter(), Counter()
    start = date.fromisoformat(order["start_on"])
    with Image.open(data / "simulasi-tutupan-2020.tif") as forest, Image.open(data / "simulasi-tahun-hilang.tif") as loss:
        check(grid(forest) == grid(loss) and forest.mode == loss.mode == "L", "Grid raster berbeda")
        for code, row in lots.items():
            for field in ("kg", "price_idr_kg", "ready_day"):
                row[field] = int(row[field])
                check(row[field] > 0, f"{field} tidak positif pada {code}")
            check(date.fromisoformat(row["harvest_date"]) <= start + timedelta(days=row["ready_day"]-1), code)
            check(row["evidence_state"] in ("MISSING", "COMPLETE")
                  and row["risk_flag"] in ("CLEAR", "REVIEW"), f"Status tidak dikenal {code}")
            check(all(row[k] == order[k] for k in ("commodity", "grade")), f"Mutu berbeda {code}")
            p = row["plot_code"]
            geo[p] = inspect_fixture(plots[p], row, forest, loss)
            if row["reserved_ref"]:
                bucket = "allocated"
            elif geo[p][1] != "CLEAR" or row["risk_flag"] != "CLEAR":
                bucket = "held"
            elif row["evidence_state"] == "MISSING":
                bucket = "missing"
            else:
                bucket = "ready"
            row["bucket"] = bucket
            kg[bucket] += row["kg"]
            n[bucket] += 1
    return order, lots, geo, dict(kg), dict(n)


def verify_order(order, lots):
    """Enumerasi QA untuk fixture 10 ton. Tidak mengimpor modul planner atau kunci uji."""
    available = {k: r for k, r in lots.items() if r["bucket"] in ("ready", "missing")}
    surplus = sum(r["kg"] for r in available.values()) - order["target_kg"]
    max_count, weight = 0, 0
    for size in sorted(r["kg"] for r in available.values()):
        weight += size
        if weight > surplus:
            break
        max_count += 1
    check(0 <= surplus and max_count <= 4, "Di luar batas ukuran fixture QA")
    total = sum(r["kg"]*r["price_idr_kg"] for r in available.values())
    matches, best = Counter(), {}
    # Satu petani per lot dijamin oleh audit_inputs pada data dasar.
    late = sorted(available, key=lambda k: -available[k]["ready_day"])
    for count in range(max_count+1):
        for omitted in combinations(sorted(available), count):
            if sum(available[k]["kg"] for k in omitted) != surplus:
                continue
            cost = total - sum(available[k]["kg"]*available[k]["price_idr_kg"] for k in omitted)
            if cost > order["budget_idr"]:
                continue
            day = next(available[k]["ready_day"] for k in late if k not in omitted)
            farmers = len(available) - count
            for due in (5, 4):
                if day > due:
                    continue
                matches[due] += 1
                scores = {"FAST": (day, cost, -farmers), "INCLUSIVE": (-farmers, cost, day)}
                if day < due:
                    scores["BALANCED"] = (cost, -farmers, day)
                for strategy, score in scores.items():
                    key = due, strategy
                    if key not in best or score < best[key][0]:
                        best[key] = score, omitted
    actual = []
    for (due, strategy), (_, omitted) in sorted(best.items()):
        selected = [r for k, r in available.items() if k not in omitted]
        recovered = [r for r in selected if r["bucket"] == "missing"]
        actual.append(dict(deadline_day=due, strategy=strategy,
                           kg=sum(r["kg"] for r in selected),
                           farmer_count=len({r["farmer_code"] for r in selected}),
                           cost_idr=sum(r["kg"]*r["price_idr_kg"] for r in selected),
                           ready_day=max(r["ready_day"] for r in selected),
                           recovered_farmers_in_plan=len(recovered),
                           recovered_kg_in_plan=sum(r["kg"] for r in recovered),
                           omitted=list(omitted)))
    return dict(matches), actual


def run(folder):
    order, lots, geo, kg, n = audit_inputs(folder)
    matches, actual = verify_order(order, lots)
    # Baca kunci setelah seluruh perhitungan selesai.
    check(kg == {"ready": 8500, "missing": 1800, "held": 1700, "allocated": 2000}, str(kg))
    reference = unique(rows(folder / "qa/kunci-spasial.csv"), "plot_code")
    check(geo.keys() == reference.keys(), "Daftar kebun tidak cocok")
    for p, (counts, status) in geo.items():
        columns = ("pixels", "valid_pixels", "forest_pixels", "loss_after_2020_pixels", "overlap_pixels")
        check(counts == [int(reference[p][f]) for f in columns]
              and status == reference[p]["expected_status"], f"Perbedaan spasial {p}")
    by_key = {(str(x["deadline_day"]), x["strategy"]): x for x in actual}
    refs = rows(folder / "qa/hasil-acuan.csv")
    check(len(refs) == len(by_key) == 6, "Harus ada enam kasus")
    for ref in refs:
        x = by_key.pop((ref["deadline_day"], ref["strategy"]))
        check(all(str(v) == ref[k] for k, v in x.items() if k != "omitted"), f"Selisih hasil {x}")
    partial = kg["ready"] + sum(lots[f"L{i:03}"]["kg"] for i in range(85,89))
    check(partial == 9500, "Perbaikan empat berkas berbeda")
    return {"scope":"Simulasi QA lokal, bukan uji aplikasi atau data hutan asli",
            "lot_count":n, "kg":kg, "total_kg":sum(kg.values()),
            "plot_checks":len(geo), "held":{p:s for p, (_,s) in geo.items() if s != "CLEAR"},
            "ready_partial_kg":partial, "ready_full_kg":kg["ready"]+kg["missing"],
            "feasible_combinations":matches, "checks":actual}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--paket", type=Path, default=DEFAULT)
    parser.add_argument("--hasil", type=Path)
    args = parser.parse_args()
    report = json.dumps(run(args.paket), ensure_ascii=False, indent=2)
    if args.hasil:
        args.hasil.write_text(report+"\n", encoding="utf-8")
    print(report)

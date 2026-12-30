"""Jalankan K03 dari data awal, bandingkan dengan arsip dan ukur hasil ekspor simulasi."""

from io import BytesIO
import json

from pypdf import PdfReader

from export import build_package
from qa.demo_k03 import run
from qa.demo_k04 import DATA, OUT, QA, demo_inputs, read
from qa.validasi_demo import check, rows


def validate():
    fresh, cases = run()
    saved = read(QA / "hasil-k03.json")
    check(cases == saved["matched"], "Referensi K03 berubah")
    stock = {r["lot_code"]: r for r in rows(DATA / "stok-demo.csv")}
    verified = []
    for days in (5, 4):
        key = f"day_{days}"
        check(fresh[key]["plans"] == saved["snapshots"][key]["plans"], "Rencana K03 berubah")
        for plan in fresh[key]["plans"]:
            inputs = demo_inputs(days, plan["strategies"][0], results=fresh)
            pkg = build_package(*inputs)
            files = pkg["files"]
            m = pkg["manifest"]
            geo = json.loads(files["kebun.geojson"])["features"]
            pdf = PdfReader(BytesIO(files["ringkasan.pdf"]))
            register = {}
            for page in pdf.pages:
                lines = page.extract_text().splitlines()
                if "Subtotal halaman (kg)" not in lines:
                    continue
                for i in range(lines.index("Kg")+1, lines.index("Subtotal halaman (kg)"), 7):
                    lot, plot, farmer, _, _, _, kg = lines[i:i+7]
                    check(lot not in register, "Lot berulang pada PDF")
                    register[lot] = (plot, farmer, int(kg.replace(".", "")))
            mapped = {lot["lot_code"]: (f["id"], f["properties"]["farmer_code"], lot["kg"])
                      for f in geo for lot in f["properties"]["lots"]}
            original = {k: (stock[k]["plot_code"], stock[k]["farmer_code"], int(stock[k]["kg"]))
                        for k in plan["lot_ids"]}
            check(original == mapped == register, "Identitas atau berat lot tidak konsisten")
            pdf_kg = sum(v[2] for v in register.values())
            geo_kg = sum(f["properties"]["kg"] for f in geo)
            check(pdf_kg == geo_kg == plan["kg"] == m["target_kg"], "Total berbeda")
            recovered = [k for k in register if stock[k]["evidence_state"] == "MISSING"]
            verified.append(dict(
                days=days, strategies=plan["strategies"], ready_on=m["ready_on"],
                pdf_pages=len(pdf.pages), pdf_kg=pdf_kg, geojson_kg=geo_kg,
                lots=len(register), plots=len(geo), farmers=len({v[1] for v in register.values()}),
                recovered_kg_allocated=sum(register[k][2] for k in recovered),
                recovered_farmers_allocated=len({register[k][1] for k in recovered}),
                same_lots_as_k03=True))
            if days == 5 and "INCLUSIVE" in plan["strategies"]:
                check(read(OUT / "manifest.json") == m, "Versi contoh berbeda, jalankan qa.demo_k04")
                for name, data in files.items():
                    check((OUT / name).read_bytes() == data, f"Contoh {name} berubah")
    initial = fresh["initial"]["available_kg"]
    eligible = fresh["day_5"]["available_kg"]
    return dict(scope="Simulasi lokal K03 dan K04. G2 disimulasikan, layanan G3 belum terhubung.",
                initial_kg=initial, eligible_after_review_kg=eligible, recovered_kg=eligible-initial,
                scenarios=verified)


if __name__ == "__main__":
    result = validate()
    (QA / "hasil-k04.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    for row in result["scenarios"]:
        print(row["days"], "hari", "/".join(row["strategies"]), row["lots"], "lot",
              row["pdf_kg"], "kg PDF =", row["geojson_kg"], "kg GeoJSON")

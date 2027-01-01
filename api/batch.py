"""B02 dan T01 untuk CSV sintetis bawaan. Tidak menerima unggahan jaringan."""
import csv
from datetime import date, timedelta
from io import StringIO
import json
from math import isfinite

FIELDS = ("farmer_code,plot_code,lot_code,commodity,grade,kg,price_idr_kg,ready_day,"
          "harvest_date,lon,lat,evidence_state,risk_flag,reserved_ref").split(",")


def validate(raw, plots, start_on):
    if len(raw) > 1_000_000:
        raise ValueError("CSV melebihi 1 MB")
    start = date.fromisoformat(start_on)
    reader = csv.DictReader(StringIO(raw.decode("utf-8-sig"),newline=""), strict=True)
    if reader.fieldnames != FIELDS:
        raise ValueError("Kolom tidak sesuai CSV simulasi")
    errors, rows = [], {}
    try:
        for n, row in enumerate(reader, 1):
            if n > 1000:
                raise ValueError("CSV melebihi 1.000 baris")
            try:
                if None in row or any(v is None or v != v.strip() for v in row.values()):
                    raise ValueError("Kolom tidak lengkap atau spasi ambigu")
                code = row["lot_code"]
                if not code or code in rows:
                    raise ValueError("Kode lot kosong atau duplikat")
                if not row["farmer_code"] or row["plot_code"] not in plots:
                    raise ValueError("Petani kosong atau kebun tidak terdaftar")
                if not row["commodity"] or not row["grade"]:
                    raise ValueError("Mutu dan komoditas diperlukan")
                for k in ("kg","price_idr_kg","ready_day"):
                    if not row[k].isascii() or not row[k].isdigit() or not 0 < int(row[k]) < 2**63:
                        raise ValueError("Nilai tidak sah untuk "+k)
                if date.fromisoformat(row["harvest_date"]) > start + timedelta(days=int(row["ready_day"])-1):
                    raise ValueError("Panen sesudah tanggal siap")
                for k,limit in (("lon",180),("lat",90)):
                    val = float(row[k])
                    if not isfinite(val) or abs(val)>limit:
                        raise ValueError("Koordinat tidak sah")
                if (row["evidence_state"] not in ("COMPLETE","MISSING")
                        or row["risk_flag"] not in ("CLEAR","REVIEW")
                        or row["reserved_ref"] not in ("","LEGACY-01")):
                    raise ValueError("Penanda di luar simulasi")
                rows[code] = row
            except (ValueError,OverflowError) as e:
                errors.append(f"Baris {reader.line_num} · {e}")
    except csv.Error as e:
        raise ValueError(f"Baris {reader.line_num} · CSV rusak") from e
    if errors or not rows:
        raise ValueError("\n".join(errors) or "CSV kosong")
    return rows


def import_demo(db, raw, source, start_on):
    """Dipanggil di dalam transaksi ruang demo. Tidak mengubah sumber di disk."""
    rows = validate(raw,source.checks,start_on)
    if rows != source.rows:
        raise ValueError("Gunakan batch yang sama dengan sumber GIS simulasi")
    db.execute("CREATE TABLE IF NOT EXISTS demo_lots(code TEXT PRIMARY KEY, body TEXT NOT NULL)")
    saved = {key:json.loads(value) for key,value in db.execute("SELECT code,body FROM demo_lots")}
    if saved and saved != rows:
        raise ValueError("Versi batch berubah. Gunakan ruang uji baru.")
    if not saved:
        db.executemany("INSERT INTO demo_lots VALUES(?,?)",
                       [(code,json.dumps(row)) for code,row in rows.items()])
    return {"inserted":0 if saved else len(rows), "total_kg":sum(int(r["kg"]) for r in rows.values())}

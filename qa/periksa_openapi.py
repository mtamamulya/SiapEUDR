"""Pemeriksaan statis rute PRD v1.3 dan klien C02. Tanpa HTTP atau kredensial."""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

# Tanda {} menerima nama parameter path apa pun. Arti kode vs ID perlu dipastikan.
PRD = (
    "GET /me", "GET /lots", "GET /plots/{}/checks", "POST /imports",
    "POST /imports/{}/commit", "GET /orders", "POST /orders", "GET /orders/{}",
    "PATCH /orders/{}", "POST /orders/{}/runs", "GET /orders/{}/events",
    "GET /tasks", "POST /tasks/{}/replies", "POST /tasks/{}/evidence",
    "POST /evidence/{}/review", "GET /orders/{}/plans", "GET /orders/{}/package",
    "POST /approvals/{}/decision", "POST /allocations/{}/release",
)
# C02 memakai rute baca ini. PRD Riki hanya merinci POST keputusan.
CLIENT = ("GET /approvals",)


def dereference(obj, doc):
    seen = set()
    while isinstance(obj, dict) and "$ref" in obj:
        ref = obj["$ref"]
        if not isinstance(ref, str) or not ref.startswith("#/") or ref in seen:
            raise ValueError("Referensi eksternal atau berulang tidak dibaca")
        seen.add(ref)
        obj = doc
        for name in ref[2:].split("/"):
            obj = obj[name.replace("~1","/").replace("~0","~")]
    if not isinstance(obj, dict):
        raise ValueError("Operasi atau parameter bukan objek")
    return obj


def check(doc):
    if not isinstance(doc, dict) or not str(doc.get("openapi","")).startswith("3.") or not isinstance(doc.get("paths"),dict):
        raise ValueError("Perlu OpenAPI 3 berbentuk JSON dengan paths")
    operations = {}
    for path, item in doc["paths"].items():
        item = dereference(item, doc)
        for method in ("get", "post", "patch"):
            if method not in item:
                continue
            operation = dereference(item[method], doc)
            servers = operation.get("servers", item.get("servers", doc.get("servers", [])))
            if path.startswith("/v1/"):
                route = path[3:]
            elif any(urlsplit(s["url"]).path.rstrip("/").endswith("/v1") for s in servers):
                route = path
            else:
                continue
            key = method.upper() + " " + re.sub(r"\{[^/{}]+\}", "{}", route)
            params = {}
            for raw in item.get("parameters", []) + operation.get("parameters", []):
                p = dereference(raw, doc)
                name = p["name"].lower() if p["in"] == "header" else p["name"]
                params[p["in"], name] = p
            operations[key] = params
    missing = []
    for key in PRD + CLIENT:
        label = ("C02" if key in CLIENT else "PRD") + " " + key
        if key not in operations:
            missing.append(label + " belum ditemukan")
            continue
        params = operations[key]
        if not key.startswith("GET "):
            for header in (["idempotency-key","if-match"] if key.startswith("PATCH ") else ["idempotency-key"]):
                if params.get(("header", header), {}).get("required") is not True:
                    missing.append(label + " belum mendeklarasikan header wajib " + header)
        query = {"GET /approvals":"active","GET /orders/{}/events":"after_seq"}.get(key)
        if query and ("query",query) not in params:
            missing.append(label + " belum mendeklarasikan parameter " + query)
    return missing


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("file", type=Path, help="Ekspor openapi.json lokal milik tim")
    args = p.parse_args()
    try:
        issues = check(json.loads(args.file.read_text(encoding="utf-8-sig")))
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        p.error("Spesifikasi belum dapat diperiksa ("+type(exc).__name__+")")
    print("Pemeriksaan statis rute dan parameter. Skema respons, izin dan transaksi belum diuji.")
    for issue in issues:
        print("-", issue)
    print("Temuan untuk dibahas:", len(issues))
    return int(bool(issues))


if __name__ == "__main__":
    raise SystemExit(main())

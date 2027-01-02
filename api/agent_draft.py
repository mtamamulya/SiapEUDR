"""Pembaca lokal terbatas untuk latihan A02. Tanpa jaringan, tanpa keputusan."""
import re
from datetime import date
from agent.a02.draft import normalize

MONTHS = "januari februari maret april mei juni juli agustus september oktober november desember".split()
DATE = r"(\d{4}-\d\d-\d\d|\d{1,2}\s+[a-z]+\s+\d{4})\b"


def iso(value):
    try:
        if "-" in value:
            return date.fromisoformat(value).isoformat()
        day, month, year = value.lower().split()
        return date(int(year), MONTHS.index(month) + 1, int(day)).isoformat()
    except ValueError:
        return ""


def single(values):
    choices = set(values)
    return choices.pop() if len(choices) == 1 else ""


def read_instruction(text):
    def find(pattern):
        return re.findall(pattern, text, flags=re.I)

    def one(pattern):
        return single(v.upper() for v in find(pattern))

    priority = single(key for key, pattern in {
        "FAST": r"\b(?:cepat|tercepat|fast)\b",
        "BALANCED": r"\b(?:seimbang|balanced)\b",
        "INCLUSIVE": r"\b(?:inklusif|inclusive|(?:sebanyak mungkin|banyak|terbanyak) petani|petani terbanyak)\b",
    }.items() if find(pattern))
    countries = {"jerman": "DE", "belanda": "NL", "prancis": "FR", "italia": "IT"}
    codes = [countries[c.lower()] for c in find(r"\b(jerman|belanda|prancis|italia)\b")]
    codes += [c.upper() for c in find(r"\bnegara\s+([a-z]{2})\b(?!-)")]
    values = dict(
        buyer_alias=one(r"\b[a-z]{2,6}-\d{1,6}\b"), country=single(codes),
        commodity=one(r"\b(?:arabika|robusta)\b"), grade=one(r"\b(?:mutu|grade)\s+([a-z0-9]+)\b"),
        quantity=one(r"(?<![\w.,-])\d[\d.,]*\s*(?:kg|ton)\b"),
        budget=one(r"\brp\s*\d+(?:[.,]\d+)*(?:\s*(?:ribu|juta|miliar))?\b"),
        start_on=single(map(iso, find(r"\b(?:mulai|sejak|dari)\s+" + DATE))),
        due_on=single(map(iso, find(r"\b(?:paling lambat|tenggat|maksimal|hingga|sampai)\s+" + DATE))),
        priority=priority,
    )
    return present(values)


def present(values):
    """Hanya tampilkan hasil normalisasi yang valid, dengan satuan siap ditinjau."""
    draft, missing = normalize(values)
    values = {field: "" if field in missing else value for field, value in values.items()}
    for field, key, prefix, suffix in (("quantity", "target_kg", "", " kg"), ("budget", "budget_idr", "Rp", "")):
        if key in draft:
            values[field] = prefix + f"{draft[key]:,}".replace(",", ".") + suffix
    return {"values": values, "missing": missing}

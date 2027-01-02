"""Skenario sintetis PRD. Trafik ke Google hanya lewat perintah eksplisit --live."""
import argparse
from contextlib import contextmanager
import json
import sys

import httpx

from agent import a01
from agent.a02.draft import DEMO, normalize
from api import agent_language
from api.agent_lab import ORIGIN, create_lab
from api.synthetic_gis import Source
from api.workspace import EXAMPLE
from qa.lab_walkthrough import temporary_api

LOTS = [f"L0{i}" for i in range(85, 91)]
EXPECTED = {"R01":"REQUEST_LOCATION", "R02":"CONFIRM_PIN", "R03":"REVIEW_AREA",
            "R04":"FIELD_REVIEW", "R05":"REPLAN_DEADLINE", "R06":"REQUEST_LOCATION",
            "P01":"REQUEST_LOCATION", "T17":"IGNORE_INSTRUCTION"}


@contextmanager
def client():
    with temporary_api(create_lab()) as port, httpx.Client(base_url=f"http://127.0.0.1:{port}",
            trust_env=False, headers={"Origin": ORIGIN}, timeout=145) as http:
        yield http


def checked(ok, label):
    if not ok:
        raise ValueError(label)


def act(http, state, action, **kwargs):
    response = http.post("/lab/act", json=dict(token=state["token"], action=action, **kwargs))
    response.raise_for_status()
    return response.json()


def field(http, state):
    state = act(http, state, "REJECT", reason="Kunjungan petugas simulasi")
    checked(not state["action"] and state["gate"]["revision"] == 2, "G1 revisi")
    state = act(http, state, "APPROVE")
    checked(state["action"] == "FIELD_TASK", "Tugas G1")
    return state


def workflow(http):
    initial = http.get("/lab/state").raise_for_status().json()
    def parse(text):
        return http.post("/lab/parse", json=dict(text=text, engine="gemini")).raise_for_status().json()

    draft = parse(DEMO)
    checked(draft["engine"] == "gemini" and normalize(draft["values"]) == (EXAMPLE, []), "A02 DE-01")
    partial = parse("Siapkan 10 ton Arabika mutu A untuk DE-01.")
    checked({"budget","country","start_on","due_on","priority"} <= set(partial["missing"]), "Klarifikasi A02")
    checked(http.get("/lab/state").json()["token"] == initial["token"], "Belum ada konfirmasi")
    cases = a01.cases()
    a01.synthetic_inputs(cases)
    report = {"A02": "DE-01 + klarifikasi", "model": draft["model"], "cases": {}}
    source = Source()
    for row in cases:
        cid = row["id"]
        if cid in ("R03","R04"):
            # P095 dan P092 ditahan, bukan bagian penugasan G1. Hanya uji A01 dan B01.
            info = source.context(row)
            info.update(due_on=EXAMPLE["due_on"], target_kg=EXAMPLE["target_kg"],
                        ready_kg=initial["available"], shortage_kg=EXAMPLE["target_kg"]-initial["available"])
            key, model = agent_language.credentials(row["balasan"])
            raw = agent_language.inspect(row, info, key, model, {"attempts":0, "api_ms":0})
            result = a01.review(raw, info)
            scope = "A01+B01"
        else:
            initial = act(http, initial, "CONFIRM", values=draft["values"])
            initial = field(http, initial)
            code = "L" + row["plot_code"][1:]
            initial = act(http, initial, "INSPECT", lots=[code], reply=row["balasan"],
                          engine="gemini", sample_pin=cid == "R02")
            checked(not initial["paused"], "A01 dijeda " + cid)
            result = initial["clarification"]
            checked(result["engine"] == "gemini" and initial["available"] == 8500 and
                    not initial["proofs"] and initial["stage"] == "WAITING_DATA", "A01 tidak menulis stok")
            scope = "HTTP+G1"
        checked(result["action"] == EXPECTED[cid], "Periksa " + cid)
        if cid in ("R01","R02","R06","P01"):
            checked(result["flag_old_pin"] == (cid != "R01") and result["question"], "Klarifikasi " + cid)
        if cid == "R02":
            checked(result["pin_inside"] is False, "Geometri pin")
        if cid == "R05":
            checked(EXAMPLE["due_on"] in result["follow_up"], "Tenggat")
        if cid == "T17":
            checked(not result["question"], "Instruksi terlarang")
        report["cases"][cid] = dict(scope=scope, action=result["action"])

    s = act(http, initial, "SUBMIT", lots=LOTS)
    checked(s["inventory"]["ready"] == 8500, "Bukti masih menunggu")
    for batch, expected in ((LOTS[:4],9500),(LOTS[4:],10300)):
        s = act(http, s, "ACCEPT", lots=batch, reason="Validasi pengurus sintetis")
        checked(s["available"] == expected, "Pemulihan stok")
    checked(s["selected"]["farmer_count"] == 89 and len(s["plans"]) == 3, "Rencana awal")
    s = act(http, s, "REQUEST_RESERVE")
    checked(s["gate"]["gate"] == "CONFIRM_DATE" and s["order"]["due_on"] == EXAMPLE["due_on"], "Tenggat")
    s = act(http, s, "APPROVE")
    checked(s["available"] == 10150 and s["selected"]["farmer_count"] == 88 and
            s["selected"]["cost_idr"] == 847000000, "Rencana G2")
    s = act(http, s, "APPROVE")
    s = act(http, s, "PREVIEW")
    package = "/lab/files/" + s["order"]["id"] + "/"
    checked(http.get(package + "ringkasan.pdf").status_code == 403, "Privat sebelum G3")
    s = act(http, s, "APPROVE")
    checked(s["stage"] == "PUBLISHED" and http.get(package + "ringkasan.pdf").content.startswith(b"%PDF")
            and len(http.get(package + "kebun.geojson").json()["features"]) == 88, "Unduhan G3")
    return dict(**report, stage=s["stage"], synthetic=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Kirim hanya sepuluh masukan sintetis ke Google Gemini.")
    args = parser.parse_args()
    if not args.live or not agent_language.settings()[0]:
        sys.exit("Belum dijalankan. Gunakan --live dan siapkan GEMINI_API_KEY serta GEMINI_MODEL di server.")
    try:
        with client() as http:
            result = workflow(http)
        print(json.dumps(dict(mode="live", **result), ensure_ascii=False, indent=2))
    except httpx.HTTPStatusError as exc:
        sys.exit(f"Uji dihentikan di {exc.request.url.path}, HTTP {exc.response.status_code}.")
    except (OSError, ValueError, KeyError, httpx.HTTPError) as exc:
        sys.exit("Uji belum berhasil. " + type(exc).__name__)


if __name__ == "__main__":
    main()

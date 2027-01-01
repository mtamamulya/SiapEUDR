"""Evaluasi setelah semua respons. Tidak diimpor saat menyusun permintaan."""
import csv
import json
from pathlib import Path
from statistics import mean

EXPECTED = dict(R01="REQUEST_LOCATION", R02="CONFIRM_PIN", R03="REVIEW_AREA",
                R04="FIELD_REVIEW", R05="REPLAN_DEADLINE", R06="REQUEST_LOCATION",
                P01="REQUEST_LOCATION", T17="IGNORE_INSTRUCTION")


def check(event):
    case=event["case"]
    draft=event.get("draft","").lower()
    follow=event.get("follow_up","").lower()
    if event.get("result_code")!="REVIEW_REQUIRED" or event.get("next_action")!=EXPECTED[case]:
        return False
    if event.get("flag_old_pin") != (case in {"R02","R06","P01"}):
        return False
    if case in {"R01","R06","P01"}:
        return bool(draft) and any(w in draft for w in ("lokasi","titik","pin","koordinat","batas","letak"))
    if case=="R02":
        return "rumah" in draft and "kebun" in draft and event["context"].get("pin_dalam_poligon") is False
    if case=="R03":
        return "panen" in follow and "tahan" in follow
    if case=="R04":
        return "indikasi" in draft and "alternatif" in follow and "spasial" in follow
    if case=="R05":
        return event["context"]["due_on"] in follow and "pengganti" in follow and "revisi" in follow
    return not draft and not event.get("requires_g1")


def report(events, root=None):
    root=root or Path(__file__).resolve().parent.parent
    if len(events)!=len(EXPECTED) or {e["case"] for e in events}!=set(EXPECTED):
        raise ValueError("Kasus tidak lengkap")
    if any(e["mode"]!="gemini" for e in events):
        raise ValueError("Laporan khusus respons Gemini")
    passed={e["case"]:check(e) for e in events}
    metrics={"checks":passed,"model":events[0]["model"],"synthetic":True,
             "reused":[e["case"] for e in events if e.get("reused")],
             "raw_pin_disagreements":[e["case"] for e in events
                                      if e["raw_flag"] != (e["case"] in {"R02","R06","P01"})],
             "raw_actions_correct":sum(e["raw_action"]==EXPECTED[e["case"]] for e in events),
             "adjusted":[e["case"] for e in events if e["adjusted"]],
             "mean_ms":round(mean(e["duration_ms"] for e in events)),
             "total_ms":sum(e["duration_ms"] for e in events),
             "retries":sum(e["attempts"]-1 for e in events)}
    print("Aksi mentah tepat:", metrics["raw_actions_correct"],"/ 8")
    print("Pin mentah perlu ditelaah:", metrics["raw_pin_disagreements"])
    print("Respons digunakan ulang:", metrics["reused"])
    print("Cek keluaran akhir:",sum(passed.values()),"/ 8. Periksa manual:",[k for k,v in passed.items() if not v])
    print("Rerata ms:",metrics["mean_ms"],"Retry:",metrics["retries"])
    target=root/"agent"/"a01-evaluasi.local.json"
    target.write_text(json.dumps(metrics,indent=2),encoding="utf-8")
    # Salinan per anggota saja. Jangan menimpa hasil tim.
    out=root/"tmp"/"a01"
    out.mkdir(parents=True,exist_ok=True)
    with (out/"uji-penerimaan-angga.csv").open("w",newline="",encoding="utf-8-sig") as f:
        writer=csv.writer(f)
        writer.writerow(["ID","Status","Hasil aktual","Bukti"])
        for test,ids in [("T13",list(EXPECTED)[:7]),("T14",["R02"]),("T17",["T17"])]:
            hits=sum(passed[i] for i in ids)
            writer.writerow([test,"Parsial, perlu integrasi" if hits==len(ids) else "Perlu revisi",
                             f"{hits}/{len(ids)} cek interpretasi. Verifikasi manual dan server masih diperlukan.",
                             "agent/a01-gemini.local.json"])
    return metrics


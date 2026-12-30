"""Uji alat QA dengan masukan buatan di memori, terpisah dari catatan peserta."""

from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from unittest.mock import patch

from PIL import Image
from pypdf import PdfWriter

from qa.dampak_k05 import FIELDS, METHODS, schedule, summarize, manual_input
from qa.demo_k04 import QA, read
from qa.k05 import register
from qa.periksa_k05 import review, file_issues, video_issues
from qa.validasi_demo import rows


def sessions():
    flagged=" ".join(f"L{i:03}" for i in range(85,101))
    fixed=" ".join(f"L{i:03}" for i in range(85,91))
    plan=next(p for p in read(QA/"hasil-k03.json")["snapshots"]["day_5"]["plans"]
              if "INCLUSIVE" in p["strategies"])
    return [dict(zip(FIELDS,[a,b,c,"unit-test","test",a,"0",flagged,
                              fixed if c==METHODS[2] else "-",
                              " ".join(plan["lot_ids"]) if c==METHODS[2] else "-","3",a+b]))
            for a,b,c in schedule()]


class K05Tests(unittest.TestCase):
    def test_manual_comparison_same_starting_stock_no_key(self):
        material=manual_input()
        self.assertEqual((len(material),sum(int(r["kg"]) for r in material)),(100,14000))
        self.assertNotIn("expected_status",material[0])
        self.assertNotIn("bucket",material[0])
        self.assertEqual(next(r for r in material if r["plot_code"]=="P094")["piksel_valid"],0)

    def test_median_requires_three_complete_trials(self):
        data=sessions()
        data[0]["bukti"]=""
        res=summarize(data)
        self.assertEqual(res["sesi_lengkap"],8)
        self.assertIsNone(res["median"][METHODS[0]])
        self.assertEqual(res["median"][METHODS[1]]["kg_alokasi"],0)
        result=res["median"][METHODS[2]]
        self.assertEqual([result[k] for k in ("aktif_detik","kg_pulih","kg_pulih_teralokasi",
                                              "kg_alokasi","petani_unik")],[2,1800,1500,10000,89])

    def test_missed_and_false_alarms_by_unique_lot(self):
        data=sessions()
        data[0]["lot_ditandai_awal"]="L001 L085"
        first=summarize(data)["rincian"][0]
        self.assertEqual((first["terlewat"],first["alarm_palsu"]),(15,1))

    def test_reject_invalid_sessions(self):
        for key,value in [("aktif_detik","nan"),("tunggu_detik","-1"),("lot_ditandai_awal","L001 L001"),
                          ("lot_dipulihkan","L095"),("lot_dialokasikan","L001"),("bukti","12"),
                          ("versi","beda"),("metode","agen")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                ex=sessions()
                ex[0][key]=value
                summarize(ex)

    def test_keep_manual_evidence(self):
        with TemporaryDirectory() as d:
            path=Path(d)/"data.csv"
            register({"T12":"lokal"},path)
            path.write_text(path.read_text(encoding="utf-8-sig").replace("Uji lokal","Lulus integrasi"),
                            encoding="utf-8-sig")
            register({"T12":"jangan timpa"},path)
            data=rows(path)
            self.assertEqual(len(data),24)
            self.assertEqual(data[11]["Hasil aktual"],"lokal")

    def test_drafts_and_missing_links_not_ready(self):
        cfg=read(QA/"templates/pengumpulan-k05.json")
        for name in ("repo","aplikasi","video"):
            cfg[name]["url"]=""
        cfg["video"]["file"]=""
        cfg["proposal"]["jumlah_layar_asli"]=0
        with TemporaryDirectory() as d:
            path=Path(d)/"draft.pdf"
            pdf=PdfWriter()
            pdf.add_blank_page(width=595, height=842)
            pdf.write(path)
            cfg["proposal"]["file"]=str(path)
            cfg["orisinalitas"]["file"]=""
            outcome=review(cfg)
        self.assertEqual(len(outcome),6)
        self.assertTrue(any("tangkapan layar" in message for message in outcome["proposal"]["kendala"]))
        for name in ("repo","aplikasi","video"):
            self.assertFalse(outcome[name]["lengkap_menurut_catatan"])

    def test_poster_pixel_dimensions(self):
        with TemporaryDirectory() as d:
            p=Path(d)/"SoftDev_Tim_Ketua_Poster.png"
            for height in [1300,1350]:
                Image.new("RGB",(1080,height)).save(p)
                problems=file_issues("poster",{"file":str(p)},"SoftDev_Tim_Ketua_")
                self.assertEqual(len(problems),int(height!=1350))

    @patch("qa.periksa_k05.run")
    def test_duration_and_resolution(self,process):
        for seconds,height,expected in [(90,720,0),(180,720,0),(89,720,1),(181,600,2)]:
            process.return_value.stdout=json.dumps({"streams":[{"height":height,"width":1280}],
                                                   "format":{"duration":seconds}})
            self.assertEqual(len(video_issues(Path(__file__))),expected)

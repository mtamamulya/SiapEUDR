"""Read the XLSX files produced by the website, without a network or Excel installation."""

from datetime import date, timedelta
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest import TestCase
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def value(cell):
    text = cell.find(f"{NS}is/{NS}t")
    if text is not None:
        return text.text
    number = cell.findtext(f"{NS}v")
    return int(number) if number else None


class WebExports(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.output = Path(cls.enterClassContext(TemporaryDirectory()))
        subprocess.run(["node", "qa/web_exports.mjs", str(cls.output)], cwd=ROOT, check=True, timeout=45)

    def read(self, report, index=1):
        with ZipFile(self.output / f"SiapEUDR-{report}-sintetis.xlsx") as book:
            self.assertIsNone(book.testzip())
            parts = {name: ET.fromstring(book.read(name)) for name in book.namelist()}
            sheets = parts["xl/workbook.xml"].find(NS + "sheets")
            self.assertIn("(simulasi)", sheets[index - 1].get("name"))
            sheet = parts[f"xl/worksheets/sheet{index}.xml"]
            self.assertEqual(sheet.find(f".//{NS}pane").get("topLeftCell"), "A2")
            self.assertIsNone(sheet.find(f".//{NS}f"))
            rows = sheet.find(NS + "sheetData")
            self.assertTrue(all(len(row) == len(rows[0]) for row in rows))
            if report != "ringkasan":
                self.assertEqual(sheet.find(NS + "autoFilter").get("ref"), sheet.find(NS + "dimension").get("ref"))
            for r, row in enumerate(rows, 1):
                self.assertEqual([c.get("r") for c in row], [f"{chr(65 + i)}{r}" for i in range(len(row))])
            return [[value(c) for c in row] for row in rows]

    def test_filtered_stock(self):
        header, *rows = self.read("stok-allocated")
        self.assertEqual(header, ["Lot", "Petani", "Kebun", "Berat (kg)", "Status", "Peta",
                                  "Keterangan peta", "Bukti", "Tanggal siap", "Catatan"])
        self.assertEqual([r[0] for r in rows], ["L096", "L097", "L098", "L099", "L100"])
        self.assertEqual(sum(r[3] for r in rows), 2000)
        self.assertEqual(rows[0][1:8], ["F096", "P096", 400, "Teralokasi", "CLEAR", "Tidak ada sinyal tahan", "Lengkap"])
        self.assertEqual(date(1899, 12, 30) + timedelta(days=rows[0][8]), date(2026, 12, 30))
        self.assertIsNone(rows[0][9])

    def test_summary_matches_inventory_and_order(self):
        _, *lots = self.read("stok-all")
        self.assertEqual(len(lots), 100)
        stock = self.read("ringkasan", 2)
        self.assertEqual(stock[-1], ["Total", 14000])
        self.assertEqual(sum(r[3] for r in lots), stock[-1][1])
        self.assertEqual(self.read("ringkasan")[1][:4], ["DE-01", 10000, 8500, 1500])
        self.assertEqual(self.read("pesanan")[1][4:7], [10000, 1500, 900000000])

    def test_review_selection_and_saved_notes_are_literal(self):
        _, *selected = self.read("daftar-tinjauan")
        self.assertEqual(len(selected), 5)
        self.assertNotIn("L088", [r[1] for r in selected])
        self.assertEqual(sum(r[3] for r in selected), 1400)
        _, *tasks = self.read("draf-tugas")
        self.assertEqual(len(tasks), 6)
        self.assertEqual(tasks[0][5:], ["DE-01", "Menunggu G1", '=1+1, "Gayo" & <kopi>\nBaris kedua'])

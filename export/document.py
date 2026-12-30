"""Tata letak A4 untuk ringkasan, register lot, dan lampiran keputusan."""

from collections import Counter
from datetime import date
from io import BytesIO
from math import ceil, cos, radians

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas


W, H = A4
M = 41
RIGHT = W - M
WIDTH = RIGHT - M
PINE, INK, FADE = "#124A3C", "#1B342E", "#4D695F"
LIGHT, LINE, RUST = "#EFF5EF", "#C8D9D1", "#9D4327"
WHITE, SAND = "#FFFFFF", "#FAF1E5"
MONTH = "Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des".split()
CHUNK = 30
AUDIT_CHUNK = 9


def day(iso):
    d = date.fromisoformat(iso)
    return f"{d.day:02d} {MONTH[d.month-1]} {d.year}"


def fmt(n):
    return f"{n:,}".replace(",", ".")


def identity(meta):
    return (f'{meta["order_code"]} / v{meta["order_version"]}     '
            f'{meta["allocation_code"]} / v{meta["allocation_version"]}     R{meta["revision"]:02d}')


class Document:
    def __init__(self, collection, rows, events):
        self.meta = collection["metadata"]
        self.features = collection["features"]
        self.rows = rows
        self.events = events
        self.total = 1 + ceil(len(rows)/CHUNK) + ceil(len(events)/AUDIT_CHUNK)
        self.buf = BytesIO()
        self.c = Canvas(self.buf, pagesize=A4, invariant=1, pageCompression=1, lang="id-ID")
        self.c.setTitle("SiapEUDR | Simulasi pesanan " + self.meta["order_code"])
        self.c.setAuthor("SiapEUDR")
        self.c.setCreator("SiapEUDR K04")

    def text(self, x, y, s, size=10, color=INK, font="Helvetica", right=False, width=None):
        s = str(s)
        if width and stringWidth(s, font, size) > width:
            size *= width / stringWidth(s, font, size)
            if size < 6:
                raise ValueError("Teks terlalu panjang untuk kolom PDF")
        self.c.setFillColor(HexColor(color))
        self.c.setFont(font, size)
        func = self.c.drawRightString if right else self.c.drawString
        func(x, H-y, s)

    def label(self, x, y, s, size=9, color=PINE, **kw):
        self.text(x, y, s, size, color, "Helvetica-Bold", **kw)

    def box(self, x, y, w, h, color):
        self.c.setFillColor(HexColor(color))
        self.c.rect(x, H-y-h, w, h, fill=1, stroke=0)

    def line(self, x1, y1, x2, y2, color=LINE, weight=.6):
        self.c.setStrokeColor(HexColor(color))
        self.c.setLineWidth(weight)
        self.c.line(x1, H-y1, x2, H-y2)

    def header(self, title):
        n = self.c.getPageNumber()
        self.c.bookmarkPage(f"p{n}")
        self.c.addOutlineEntry(title, f"p{n}")
        self.text(M, 40, "SiapEUDR", 17, PINE, "Times-Bold")
        self.label(M+103, 39, "DATA SIMULASI", 8.6, RUST)
        self.label(RIGHT, 39, title.upper(), 8.5, FADE, right=True)
        self.line(M, 53, RIGHT, 53, PINE, 1.2)
        self.line(M, 793, RIGHT, 793)
        self.text(M, 812, identity(self.meta), 9, FADE, width=356)
        self.label(RIGHT, 812, f"SIMULASI     /     {n:02d} DARI {self.total:02d}", 8.5, right=True)

    def coffee(self):
        """Ilustrasi vektor kecil di samping nama komoditas."""
        c = self.c
        c.saveState()
        c.translate(RIGHT-112, H-139)
        c.setLineCap(1)
        c.setStrokeColor(HexColor("#89582E"))
        c.setLineWidth(1.6)
        c.bezier(0, 0, 33, 18, 75, 25, 101, 59)
        for x, y, angle, length, color in [
                (22, 10, 139, 33, "#4F8068"), (23, 10, -18, 43, PINE),
                (53, 24, 102, 42, PINE), (60, 28, -17, 52, "#42775D"),
                (74, 36, 39, 47, "#29664E")]:
            c.saveState()
            c.translate(x, y)
            c.rotate(angle)
            c.scale(length/40, length/40)
            leaf = c.beginPath()
            leaf.moveTo(0, 0)
            leaf.curveTo(7, 13, 23, 10, 40, 0)
            leaf.curveTo(23, -10, 10, -12, 0, 0)
            c.setFillColor(HexColor(color))
            c.drawPath(leaf, fill=1, stroke=0)
            c.setStrokeColor(HexColor("#C8DCC0"))
            c.setLineWidth(.5)
            c.bezier(0, 0, 16, 1.8, 21, 1.5, 37, 0)
            for i in (10, 16, 22):
                c.line(i, 1, i+6, 5)
                c.line(i, 1, i+6, -4)
            c.restoreState()
        for x, y, color in [(37, 20, RUST), (45, 15, "#DB703B"), (53, 21, "#A63322"),
                            (63, 34, "#C7552B"), (70, 30, RUST), (31, 13, "#C74925")]:
            c.setFillColor(HexColor(color))
            c.circle(x, y, 5, fill=1, stroke=0)
            c.setFillColor(HexColor("#F5B98C"))
            c.circle(x-1.4, y+2, 1.1, fill=1, stroke=0)
        c.restoreState()

    def plot_map(self, x, y, w, h):
        # Posisi relatif pada lintang lokal. Peta ini tidak dipakai menghitung luas.
        polygons = [f["geometry"]["coordinates"] for f in self.features]
        xs, ys = zip(*(point for poly in polygons for ring in poly for point in ring))
        west, east, south, north = min(xs), max(xs), min(ys), max(ys)
        mid_x, mid_y = (west+east)/2, (south+north)/2
        aspect = cos(radians(mid_y))
        scale = min((w-38)/((east-west)*aspect), (h-35)/(north-south))
        self.box(x, y, w, h, LIGHT)
        for i in range(1, 5):
            self.line(x+w*i/5, y, x+w*i/5, y+h, "#DBE7DD", .45)
            self.line(x, y+h*i/5, x+w, y+h*i/5, "#DBE7DD", .45)
        for feature, poly in zip(self.features, polygons):
            path = self.c.beginPath()
            for ring in poly:
                for i, (lon, lat) in enumerate(ring):
                    px = x+w/2 + (lon-mid_x)*scale*aspect
                    py = H-y-h/2 + (lat-mid_y)*scale
                    (path.moveTo if not i else path.lineTo)(px, py)
                path.close()
            self.c.setFillColor(HexColor(RUST if feature["properties"]["kg"] > 100 else PINE))
            self.c.drawPath(path, stroke=0, fill=1, fillMode=0)
        self.label(x+10, y+14, "U", 8)
        self.line(x+13, y+18, x+13, y+34, PINE, 1)
        self.line(x+13, y+18, x+10, y+24, PINE, 1)
        self.line(x+13, y+18, x+16, y+24, PINE, 1)

    def cover(self):
        m = self.meta
        self.header("Ringkasan pesanan")
        self.coffee()
        self.label(M, 83, "ASAL KOPI    /    GAYO, ACEH TENGAH, INDONESIA", 9.5)
        self.text(M, 124, "Kopi Arabika Gayo", 34, PINE, "Times-Bold")
        self.text(M, 148, f'Mutu {m["grade"]}     /     Pesanan {m["order_code"]}     /     '
                  f'Pembeli {m["buyer_alias"]} ({m["country"]})', 11.3, FADE, width=WIDTH-125)
        self.box(M, 171, WIDTH, 85, PINE)
        stats = [(18, "VOLUME", fmt(m["target_kg"]) + " kg", 162),
                 (199, "LOT", m["lot_count"], 87), (306, "KEBUN", m["plot_count"], 87),
                 (412, "PETANI", m["farmer_count"], 89)]
        for x, label, value, space in stats:
            self.label(M+x, 197, label, 9, "#D2E7D5")
            self.text(M+x, 233, value, 27, WHITE, "Times-Bold", width=space)
        for x, label, value in [(M, "Tanggal pesanan", m["start_on"]),
                                (M+180, "Seluruh lot siap", m["ready_on"]),
                                (M+359, "Batas kesiapan", m["due_on"])]:
            self.text(x, 283, label, 10, FADE)
            self.label(x, 304, day(value), 13)
        self.line(M, 322, RIGHT, 322)
        self.text(M, 353, "Sebaran kebun", 17, PINE, "Times-Bold")
        self.text(M+249, 352, "WGS84", 9, FADE, right=True)
        self.plot_map(M, 367, 249, 232)
        self.box(M, 610, 8, 8, PINE)
        self.text(M+13, 617, "Hingga 100 kg", 9.2, FADE)
        self.box(M+96, 610, 8, 8, RUST)
        self.text(M+109, 617, "Lebih dari 100 kg per kebun", 9.2, FADE)
        x = M+272
        self.text(x, 353, "Komposisi lot", 17, PINE, "Times-Bold")
        self.box(x, 367, RIGHT-x, 26, LIGHT)
        self.label(x+8, 384, "Kg per lot")
        self.label(x+148, 384, "Lot", right=True)
        self.label(RIGHT-8, 384, "Total kg", right=True)
        weights = sorted(Counter(r["kg"] for r in self.rows).items())
        groups = [(fmt(k), n, k*n) for k, n in weights]
        if len(weights) > 6:
            groups = groups[:5] + [("Lainnya", sum(n for _, n in weights[5:]),
                                   sum(k*n for k, n in weights[5:]))]
        for i, (k, count, kg) in enumerate(groups):
            row_y = 412+i*28
            self.text(x+8, row_y, k)
            self.text(x+148, row_y, count, right=True)
            self.text(RIGHT-8, row_y, fmt(kg), right=True)
            self.line(x, row_y+8, RIGHT, row_y+8)
        bottom = 405 + len(groups)*28
        self.box(x, bottom, RIGHT-x, 27, PINE)
        self.label(x+8, bottom+18, "Total", 10, WHITE)
        self.label(x+148, bottom+18, m["lot_count"], 10, WHITE, right=True)
        self.label(RIGHT-8, bottom+18, fmt(m["target_kg"]), 10, WHITE, right=True)
        self.text(M, 650, "Status bukti asal", 15, PINE, "Times-Bold")
        self.text(M, 670, "Bukti asal lengkap untuk semua lot dalam alokasi. Cocokkan kode kebun pada daftar lot", 10.5)
        self.text(M, 686, "dengan fitur di kebun.geojson untuk melihat batas kebun dan volume terkait.", 10.5)
        self.box(M, 708, WIDTH, 62, SAND)
        self.box(M, 708, 3, 62, RUST)
        self.label(M+13, 728, "BATAS PENGGUNAAN", 8.7, RUST)
        self.text(M+13, 745, "Seluruh data kebun dan pesanan bersifat simulasi. Peta hanya untuk penyaringan awal.", 10)
        self.text(M+13, 759, "Paket ini tidak menjamin kepatuhan EUDR dan tidak menggantikan uji tuntas pembeli.", 10)
        self.c.showPage()

    def register(self, offset):
        part = self.rows[offset:offset+CHUNK]
        self.header(f"Daftar lot   /   {offset//CHUNK+1:02d}")
        self.text(M, 93, "Daftar lot dan kebun asal", 23, PINE, "Times-Bold")
        self.text(M, 115, f"Baris {offset+1}–{offset+len(part)} dari {len(self.rows)} lot    /    "
                  f"Arabika Gayo    /    Mutu {self.meta['grade']}    /    Semua berat dalam kg", 10, FADE)
        self.box(M, 131, WIDTH, 25, PINE)
        columns = [(8, 61, "Lot"), (78, 61, "Kebun"), (148, 61, "Petani"), (218, 80, "Panen"),
                   (306, 80, "Siap"), (392, 62, "Bukti"), (505, 47, "Kg")]
        for j, (x, _, label) in enumerate(columns):
            self.label(M+x, 148, label, 9, WHITE, right=j == 6)
        for i, r in enumerate(part):
            top = 156+i*18.8
            if i % 2 == 0:
                self.box(M, top, WIDTH, 18.8, LIGHT)
            values = [r["lot_code"], r["plot_code"], r["farmer_code"], day(r["harvest_date"]),
                      day(r["ready_on"]), "Lengkap", fmt(r["kg"])]
            for j, (value, (x, size, _)) in enumerate(zip(values, columns)):
                self.text(M+x, top+12.8, value, 9.5, PINE if j in (0, 5) else INK,
                          "Helvetica-Bold" if j == 0 else "Helvetica", right=j == 6, width=size)
        y = 156+len(part)*18.8
        self.box(M, y, WIDTH, 25, PINE)
        self.label(M+8, y+17, "Subtotal halaman (kg)", 9.5, WHITE)
        self.label(RIGHT-8, y+17, fmt(sum(r["kg"] for r in part)), 10, WHITE, right=True)
        self.text(M, y+45, "Total pesanan", 10, FADE)
        self.label(RIGHT-8, y+45, fmt(self.meta["target_kg"])+" kg", 10.5, right=True)
        self.c.showPage()

    def audit(self, offset):
        m = self.meta
        self.header("Riwayat keputusan")
        self.text(M, 95, "Riwayat keputusan", 24, PINE, "Times-Bold")
        self.text(M, 118, "Peristiwa terkait pesanan sampai penetapan alokasi. Waktu ditampilkan dalam WIB.", 10.5, FADE)
        self.box(M, 140, WIDTH, 25, PINE)
        for x, label in [(10, "Tanggal dan waktu"), (130, "Peran"), (214, "Tindakan dan dasar keputusan")]:
            self.label(M+x, 157, label, 9, WHITE)
        for i, (stamp, role, title, reason, version, _) in enumerate(self.events[offset:offset+AUDIT_CHUNK]):
            top = 165+i*49
            if not i % 2:
                self.box(M, top, WIDTH, 49, LIGHT)
            self.label(M+10, top+19, day(stamp.date().isoformat()), 10)
            self.text(M+10, top+35, stamp.strftime("%H.%M WIB"), 9, FADE)
            self.label(M+130, top+19, role, 10)
            self.text(M+130, top+35, f"Pesanan v{version}", 9, FADE)
            self.label(M+214, top+19, title, 10.4)
            self.text(M+214, top+35, reason, 9.5, INK, width=WIDTH-224)
            self.line(M, top+49, RIGHT, top+49)
        y = 165+min(AUDIT_CHUNK, len(self.events)-offset)*49 + 33
        self.text(M, y, "Cara mencocokkan berkas", 16, PINE, "Times-Bold")
        self.text(M, y+22, "Cek kode pesanan, alokasi, dan revisi pada kaki halaman dengan metadata di kebun.geojson.", 10)
        self.text(M, y+39, "Satu kebun dapat memasok beberapa lot. Jumlahkan berat setiap kebun hanya satu kali.", 10)
        self.box(M, y+57, WIDTH, 48, LIGHT)
        self.label(M+12, y+76, "KONTROL VOLUME", 8.5)
        self.text(M+12, y+94, f'{m["lot_count"]} lot    /    {m["plot_count"]} kebun unik    /    '
                  f'{fmt(m["target_kg"])} kg', 11, PINE, "Helvetica-Bold")
        self.c.showPage()

    def render(self):
        self.cover()
        for offset in range(0, len(self.rows), CHUNK):
            self.register(offset)
        for offset in range(0, len(self.events), AUDIT_CHUNK):
            self.audit(offset)
        self.c.save()
        return self.buf.getvalue()

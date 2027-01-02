// Ikon cukil kayu SiapEUDR. Setiap bentuk disusun dari torehan pahat yang menebal dan menipis,
// bidang padat, dan goresan yang membuka bidang itu. Petak 24 x 24.
import type { SVGProps } from "react";

type Titik = [number, number];
type Bentuk = { isi?: string[]; gores?: string[]; aksen?: string[] };
type Props = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number | string };

const n = (v: number) => Math.round(v * 100) / 100;
const garis = (p: Titik[]) => "M" + p.map(([x, y]) => n(x) + " " + n(y)).join("L") + "Z";

/** Lengkung Catmull-Rom melalui titik, agar tepi terasa dipotong tangan. */
function lentur(p: Titik[], tutup = false): Titik[] {
  const hasil: Titik[] = [], banyak = tutup ? p.length : p.length - 1;
  const di = (i: number) => tutup ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < banyak; i++) {
    const [a, b, c, d] = [di(i - 1), di(i), di(i + 1), di(i + 2)];
    for (let k = 0; k < 7; k++) {
      const t = k / 7;
      hasil.push([0, 1].map((s) => 0.5 * (2 * b[s] + (c[s] - a[s]) * t + (2 * a[s] - 5 * b[s] + 4 * c[s] - d[s]) * t * t
        + (3 * b[s] - a[s] - 3 * c[s] + d[s]) * t ** 3)) as Titik);
    }
  }
  return tutup ? hasil : [...hasil, p[p.length - 1]];
}

/** Satu torehan pahat. Lebar berubah dari w0 ke w1 dan kedua ujungnya terpotong miring. */
function toreh(p: Titik[], w0: number, w1: number): string {
  const q = p.length > 2 ? lentur(p) : p, kiri: Titik[] = [], kanan: Titik[] = [];
  q.forEach(([x, y], i) => {
    const [ax, ay] = q[Math.max(0, i - 1)], [bx, by] = q[Math.min(q.length - 1, i + 1)];
    const jarak = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / jarak, uy = (by - ay) / jarak;
    const w = (w0 + (w1 - w0) * (i / (q.length - 1))) / 2;
    const miring = i === 0 ? -w * 0.45 : i === q.length - 1 ? w * 0.45 : 0;
    kiri.push([x - uy * w + ux * miring, y + ux * w + uy * miring]);
    kanan.push([x + uy * w - ux * miring, y - ux * w - uy * miring]);
  });
  return garis([...kiri, ...kanan.reverse()]);
}
/** Goresan yang membuka bidang padat: runcing di kedua ujung. */
function celah(a: Titik, b: Titik, lebar: number, lengkung = 0): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], r = Math.hypot(dx, dy) || 1, nx = -dy / r, ny = dx / r;
  const m = (t: number, s: number): Titik => [a[0] + dx * t + nx * s, a[1] + dy * t + ny * s];
  return garis([a, m(0.3, lengkung * 0.84 + lebar / 2), m(0.62, lengkung * 0.94 + lebar / 2.3), b,
    m(0.62, lengkung * 0.94 - lebar / 2.3), m(0.3, lengkung * 0.84 - lebar / 2)]);
}
const bidang = (...p: Titik[]) => garis(p);
const bulat = (...p: Titik[]) => garis(lentur(p, true));
const bulatan = (x: number, y: number, r: number, ry = r) =>
  bulat([x - r, y + 0.1], [x - r * 0.66, y - ry * 0.74], [x + r * 0.1, y - ry], [x + r * 0.76, y - ry * 0.66],
    [x + r, y + ry * 0.08], [x + r * 0.64, y + ry * 0.76], [x - r * 0.06, y + ry], [x - r * 0.74, y + ry * 0.68]);

function buat(nama: string, { isi = [], gores = [], aksen = [] }: Bentuk, putar = 0, arah?: "kiri" | "kanan") {
  function Ikon({ size = 24, className, ...rest }: Props) {
    return (
      <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="currentColor"
        aria-hidden={rest["aria-label"] ? undefined : true} data-arah={arah} {...rest}
        className={"ikon" + (className ? " " + className : "")}>
        <g transform={putar ? "rotate(" + putar + " 12 12)" : undefined}>
          {isi.length > 0 && <path fillRule="evenodd" d={isi.join("")} />}
          {gores.length > 0 && <path d={gores.join("")} />}
          {aksen.length > 0 && <path className="ikon-aksen" fillRule="evenodd" d={aksen.join("")} />}
        </g>
      </svg>
    );
  }
  Ikon.displayName = nama;
  return Ikon;
}

/* Petunjuk arah dan tindakan */
const panah = [toreh([[2.6, 12.5], [19.4, 11.9]], 1.5, 3), toreh([[12.6, 4.4], [21.2, 12.4]], 1.5, 3.3),
  toreh([[12.9, 19.8], [21.2, 11.5]], 1.5, 3.3)];
const siku = [toreh([[4.2, 7.8], [12.7, 16.6]], 1.6, 3.5), toreh([[19.9, 7.5], [11.4, 16.6]], 1.6, 3.5)];
export const ArrowRight = buat("ArrowRight", { gores: panah }, 0, "kanan");
export const ArrowLeft = buat("ArrowLeft", { gores: panah }, 180, "kiri");
export const ArrowUpRight = buat("ArrowUpRight", { gores: panah }, -45);
export const ChevronDown = buat("ChevronDown", { gores: siku });
export const ChevronLeft = buat("ChevronLeft", { gores: siku }, 90);
export const ChevronRight = buat("ChevronRight", { gores: siku }, -90);
export const ChevronsUpDown = buat("ChevronsUpDown", { gores: [
  toreh([[6, 14.2], [12.6, 20.6]], 1.4, 3), toreh([[18.2, 14], [11.6, 20.6]], 1.4, 3),
  toreh([[6, 9.8], [12.6, 3.4]], 1.4, 3), toreh([[18.2, 10], [11.6, 3.4]], 1.4, 3)] });
export const X = buat("X", { gores: [toreh([[4.6, 4.4], [19.6, 19.8]], 3.5, 1.8), toreh([[19.7, 4.2], [4.5, 19.6]], 1.8, 3.5)] });
export const Check = buat("Check", { gores: [toreh([[3, 12.4], [10.2, 19.4]], 1.8, 3.8), toreh([[21.3, 4], [8.8, 19.2]], 1.7, 4)] });
export const Plus = buat("Plus", { gores: [toreh([[12.3, 2.8], [11.8, 21.2]], 3.6, 2.3), toreh([[2.8, 12.3], [21.2, 11.8]], 2.3, 3.6)] });
export const Search = buat("Search", { isi: [bulatan(10, 9.9, 7.6), bulatan(9.5, 9.5, 4.9)],
  gores: [toreh([[14.8, 14.8], [21.1, 21.3]], 2.2, 4.4)] });
const baki = bidang([2.4, 16.4], [5.2, 16.7], [6, 18.9], [18, 18.7], [18.9, 16.5], [21.6, 16.8], [20.4, 21.8], [3.5, 21.6]);
export const Download = buat("Download", { isi: [baki], gores: [toreh([[12.3, 2], [12, 13.4]], 1.8, 3.3),
  toreh([[5.9, 8], [12.8, 15]], 1.4, 3.2), toreh([[18.4, 7.8], [11.4, 15]], 1.4, 3.2)] });
export const Upload = buat("Upload", { isi: [baki], gores: [toreh([[12, 15.4], [12.2, 4.4]], 1.8, 3.3),
  toreh([[5.8, 9.6], [12.8, 2.6]], 1.4, 3.2), toreh([[18.4, 9.8], [11.4, 2.6]], 1.4, 3.2)] });
const putaran = [toreh([[19.9, 13.6], [17.2, 18.9], [11.6, 20.6], [6, 18], [3.7, 12.3], [5.9, 6.5], [11.6, 3.8], [16.4, 5.4]], 1, 3.6)];
export const RefreshCw = buat("RefreshCw", { gores: [...putaran, bidang([14.2, 8.9], [21.4, 9.4], [19.6, 1.8])] });
export const RefreshCcw = RefreshCw;
export const LoaderCircle = buat("LoaderCircle", { gores: putaran });
export const List = buat("List", { isi: [bidang([2.8, 4.4], [5.9, 4], [6.1, 7.2], [3, 7.4]), bidang([2.9, 10.6], [6, 10.3], [6.1, 13.5], [2.8, 13.6]),
  bidang([2.8, 16.9], [5.9, 16.6], [6.1, 19.8], [3, 20])], gores: [toreh([[8.8, 5.8], [21.3, 5.5]], 3, 1.9), toreh([[8.8, 12.1], [21, 11.8]], 2.2, 3),
  toreh([[8.8, 18.4], [19.4, 18.1]], 3, 1.9)] });
export const SlidersHorizontal = buat("SlidersHorizontal", { isi: [bidang([7.4, 2.6], [11, 2.9], [10.8, 9.4], [7.2, 9.1]), bidang([13.6, 14.7], [17.2, 15], [17, 21.4], [13.4, 21.2])],
  gores: [toreh([[2.6, 6.2], [21.4, 5.8]], 1.6, 2.6), toreh([[2.6, 18.2], [21.4, 17.9]], 2.6, 1.6)] });
export const Scan = buat("Scan", { gores: [toreh([[3.9, 9.4], [4.1, 2.8]], 1.7, 3), toreh([[2.9, 4], [9.4, 4.2]], 3, 1.7), toreh([[14.6, 4.1], [21.1, 3.9]], 1.7, 3),
  toreh([[19.9, 2.9], [20.1, 9.4]], 3, 1.7), toreh([[20.1, 14.6], [19.9, 21.1]], 1.7, 3), toreh([[21, 20], [14.6, 19.8]], 3, 1.7),
  toreh([[9.4, 19.9], [2.9, 20.1]], 1.7, 3), toreh([[4, 21], [3.9, 14.6]], 3, 1.7)], aksen: [bulatan(12, 12, 2.8)] });
export const Layers = buat("Layers", { isi: [bidang([12.1, 2], [21.8, 7.6], [11.9, 13], [2.2, 7.5])],
  gores: [toreh([[2.3, 12], [12.5, 17.6]], 1.4, 2.7), toreh([[21.7, 11.9], [11.5, 17.6]], 1.4, 2.7),
    toreh([[2.3, 16.2], [12.5, 21.8]], 1.4, 2.7), toreh([[21.7, 16.1], [11.5, 21.8]], 1.4, 2.7)] });

/* Kebun dan kopi */
const ceri = (x: number, y: number, r: number) => [bulatan(x, y, r), celah([x - r * 0.55, y - r * 0.1], [x + r * 0.05, y - r * 0.62], r * 0.34, -0.3)];
/** Biji kopi dengan sinar pahatan. Lambang agen. */
export const Sparkles = buat("BijiAgen", { isi: [
  bulat([6.6, 17.6], [5, 13.4], [7, 8.6], [11.4, 5.8], [16, 6], [18.6, 9.4], [18, 14.2], [14.6, 18.2], [10.2, 19.6]),
  garis([...lentur([[16.8, 7.2], [13.9, 9], [13.3, 12], [11, 14.2], [7.2, 18.2]]), ...lentur([[7.2, 18.2], [9.6, 13.2], [11.6, 10.9], [12.2, 8], [16.8, 7.2]])])],
  aksen: [celah([2.2, 7.4], [6, 8.2], 1.9), celah([5.4, 2.4], [8.3, 5.4], 1.9), celah([21.9, 16.4], [18.5, 15.4], 1.9), celah([18.7, 21.6], [15.9, 18.6], 1.9), celah([12.1, 0.9], [12.5, 4.5], 1.9), celah([11.8, 23], [11.6, 20.6], 1.7)] });
/** Bukit dan matahari. Ringkasan. */
export const LayoutDashboard = buat("Bukit", { isi: [
  bidang([1.4, 21.4], [1.7, 16.8], [7.2, 8.6], [9.2, 10.6], [10.4, 9.8], [15, 15], [17.2, 13], [22.6, 18.4], [22.4, 21.6]),
  celah([7.4, 11.2], [4, 18.8], 1.5, -0.3), celah([10, 12.6], [8.4, 19.6], 1.3, 0.2), celah([12.4, 14.8], [13, 20], 1.3, 0.2), celah([17.6, 15.4], [17.4, 20.2], 1.3)],
  aksen: [bulatan(16.6, 6.5, 4.1)] });
/** Petak kebun berteras dengan pohon. Stok dan kebun. */
export const Map = buat("Kebun", { isi: [bulat([10.6, 9.4], [6.2, 8.8], [5.2, 5.2], [8.2, 1.9], [12.8, 1.7], [15.9, 4.6], [14.6, 8.5])],
  gores: [toreh([[10.6, 6.2], [10.3, 14.2]], 1.3, 2.6), toreh([[1.6, 14.6], [8, 12.3], [14.4, 13.6], [22.4, 11.2]], 1.5, 2.7),
    toreh([[1.6, 18.6], [8.4, 16.2], [15, 17.6], [22.4, 15.3]], 2.7, 1.7), toreh([[1.6, 22], [8.4, 20.2], [15, 21.4], [22.4, 19.4]], 1.6, 2.6)],
  aksen: [bulatan(8.6, 5.9, 1.25), bulatan(12.3, 4.4, 1.25)] });
const goni = bulat([4, 20.6], [2.9, 14.6], [5.4, 9.2], [8.4, 7], [12, 7.5], [15.7, 7], [18.8, 9.4], [21, 14.8], [19.9, 20.8], [12, 21.7]);
const ikat = [bidang([7.4, 2.2], [10.2, 3.5], [12, 1.9], [13.9, 3.5], [16.7, 2.1], [15.2, 5], [8.8, 5])];
/** Karung goni terikat. Pesanan dan lot. */
export const Package = buat("Karung", { isi: [goni, celah([6.6, 11.8], [5.4, 18.6], 1.4, 0.5), celah([17.5, 11.8], [18.6, 18.4], 1.4, -0.5),
  bulatan(12, 14.8, 3.2, 4)], gores: [...ikat, toreh([[7.6, 6.2], [16.5, 6]], 1, 1.5)],
  aksen: [bulatan(12, 14.8, 2.2, 3), celah([12.7, 12.2], [11.4, 17.4], 1.1, 0.5)] });
export const PackageOpen = buat("KarungTerbuka", { isi: [
  bidang([3.4, 10.4], [20.7, 10.2], [21.6, 16.4], [19.9, 21.6], [4.2, 21.7], [2.4, 16.4]), celah([7, 13], [6.2, 19.6], 1.4, 0.3), celah([12, 13.2], [12, 19.8], 1.5), celah([17, 13], [17.8, 19.6], 1.4, -0.3)],
  aksen: [bulatan(7.4, 7.2, 2.5, 2.1), bulatan(12.4, 4.6, 2.5, 2.1), bulatan(16.9, 7.3, 2.5, 2.1)] });
export const PackageSearch = buat("PeriksaKarung", { isi: [goni, celah([6.6, 11.8], [5.4, 18.6], 1.4, 0.5), bulatan(12.8, 14.2, 4.1)],
  gores: [...ikat, toreh([[14.4, 15.8], [18.4, 19.8]], 1, 1)], aksen: [bulatan(12.8, 14.2, 2.4)] });
const daun = [garis([...lentur([[12, 14.6], [6.2, 14.4], [2.6, 10.4], [1.8, 5]]), ...lentur([[1.8, 5], [8, 5.6], [11.6, 9], [12, 14.6]])]), celah([4, 7], [10.6, 12.8], 1.3, 0.3),
  garis([...lentur([[12.9, 11.6], [13, 6.4], [16.6, 2.9], [22.2, 2]]), ...lentur([[22.2, 2], [21.6, 7.8], [18, 11.2], [12.9, 11.6]])]), celah([20.4, 3.9], [14.4, 9.9], 1.2, -0.3)];
export const Sprout = buat("Tunas", { isi: daun, gores: [toreh([[12.4, 9.8], [12.2, 16], [11.4, 22.4]], 1.6, 3)] });
/** Ranting berbuah. Rencana yang bercabang. */
export const GitBranch = buat("Ranting", { gores: [toreh([[4, 22], [7.4, 14.6], [13, 8.6], [20.4, 2.6]], 3.2, 1.3), toreh([[8, 13.6], [14.4, 14.6], [18.4, 16]], 1.8, 1.2)],
  aksen: [...ceri(7.3, 6.9, 3.4), ...ceri(19, 17.6, 3.5), ...ceri(18.9, 8.6, 2.6)] });
export const Workflow = GitBranch;
/** Rumah panggung. Koperasi. */
export const Landmark = buat("RumahPanggung", { isi: [bidang([1, 10.6], [5.6, 3], [18.2, 2.8], [23, 10.4]), celah([6.8, 4.8], [4.4, 9.2], 1.1), celah([10.4, 4.8], [9.4, 9.2], 1.1), celah([14, 4.8], [14.8, 9.2], 1.1), celah([17.4, 4.8], [19.6, 9], 1.1),
  bidang([3.8, 11.6], [20.2, 11.5], [20, 17.4], [4, 17.5])], gores: [toreh([[5.4, 16.6], [5.2, 22.2]], 1.8, 2.3), toreh([[12, 16.6], [12.1, 22.2]], 1.8, 2.3), toreh([[18.6, 16.6], [18.8, 22.2]], 1.8, 2.3)],
  aksen: [bidang([10, 12.7], [14.1, 12.6], [14, 17.4], [10.1, 17.5])] });
export const Store = Landmark;
/** Petani bercaping. Orang dan akun. */
const caping = [bidang([0.9, 9.9], [7.5, 5], [12.2, 1.4], [16.7, 5], [23.1, 9.7], [17, 11.3], [7, 11.4]), celah([11.4, 3.9], [6.2, 9.6], 1.1, 0.3), celah([12.8, 3.9], [18, 9.4], 1.1, -0.3), celah([12.1, 4.4], [12.1, 10], 1)];
const bahu = bulat([2.6, 22.6], [4.2, 18.9], [8.8, 17], [12, 18.4], [15.4, 17], [20, 18.8], [21.6, 22.6], [12, 22.9]);
const wajah = bidang([7.6, 12.3], [16.4, 12.2], [15.6, 15.4], [12.1, 17.3], [8.6, 15.6]);
export const CircleUserRound = buat("Petani", { isi: [...caping, wajah, bahu] });
export const UserRoundCheck = buat("PetaniSetuju", { isi: [...caping, wajah, bidang([2.4, 22.6], [4.2, 18.8], [8.8, 17], [11.4, 18.4], [11.2, 22.7])],
  aksen: [toreh([[13, 18.4], [16.6, 21.8]], 1.3, 2.5), toreh([[22.6, 14.2], [15.8, 22]], 1.2, 2.6)] });

/* Lokasi */
const jarum = bulat([12, 18.6], [7.2, 12.8], [5.2, 8.4], [7, 3.6], [12.1, 1.5], [17.1, 3.5], [18.9, 8.2], [16.8, 12.8]);
export const MapPin = buat("Titik", { isi: [bulat([12, 23], [6.2, 15.6], [3.9, 9.9], [6.1, 4], [12.1, 1.3], [18, 3.9], [20.2, 9.7], [17.8, 15.6]), bulatan(12.1, 9.4, 3.5)], aksen: [bulatan(12.1, 9.4, 1.9)] });
export const MapPinned = buat("TitikKebun", { isi: [jarum, bulatan(12.1, 8.2, 3)], gores: [toreh([[5.8, 15.4], [1.6, 21.8]], 1.3, 2.4), toreh([[1.4, 21.4], [22.6, 21.2]], 2.4, 1.7), toreh([[18.2, 15.2], [22.4, 21.8]], 1.3, 2.4)], aksen: [bulatan(12.1, 8.2, 1.6)] });
export const Globe2 = buat("Dunia", { isi: [bulatan(12, 12, 10.2), celah([10.4, 3.2], [10.4, 20.8], 1.6, 4), celah([13.8, 3.2], [13.8, 20.8], 1.6, -4), celah([3.4, 8.6], [7.2, 8.7], 1.3), celah([10.2, 8.8], [14.2, 8.8], 1.3), celah([17, 8.7], [20.6, 8.5], 1.3),
  celah([3.4, 15], [7.2, 15.2], 1.3), celah([10.2, 15.2], [14.2, 15.2], 1.3), celah([17, 15.2], [20.6, 15], 1.3)] });

/* Berkas dan keputusan */
const lembar = bidang([4, 1.9], [14.4, 1.6], [20.2, 7.2], [20, 22.2], [3.8, 22.4]);
const lipatan = bidang([13.6, 3.2], [13.9, 7.9], [18.8, 8]);
export const FileText = buat("Lembar", { isi: [lembar, lipatan, celah([6.6, 11.4], [17.4, 11.2], 1.9), celah([6.6, 15], [17.2, 14.8], 1.9), celah([6.6, 18.6], [13.4, 18.4], 1.9)] });
const centang = [[6.9, 14.6], [9, 13], [11, 15.4], [15.8, 9.6], [17.8, 11.2], [11.2, 19.2]] as Titik[];
export const FileCheck2 = buat("LembarSah", { isi: [lembar, lipatan, bidang(...centang)] });
export const FileSearch = buat("LembarPeriksa", { isi: [bidang([3.4, 1.9], [13, 1.6], [18.4, 7], [18.3, 8.9], [13, 8.2], [8.9, 11.4], [8.3, 16.4], [11, 20.4], [10.8, 22.3], [3.2, 22.4]), bulatan(15, 15.2, 5.2), bulatan(14.7, 14.9, 2.9)],
  gores: [toreh([[18, 18.2], [22, 22.3]], 1.8, 3.4)] });
export const Files = buat("Berkas", { isi: [bidang([7.4, 1.6], [16.6, 1.4], [21.6, 6.2], [21.4, 17.6], [7.2, 17.8]), bidang([15.9, 2.9], [16, 7], [20.2, 7.1]), celah([9.6, 10.4], [19, 10.2], 1.7), celah([9.6, 13.9], [17, 13.7], 1.7)],
  gores: [toreh([[4.1, 5.6], [3.9, 21.2]], 1.6, 2.6), toreh([[2.8, 21.2], [17.4, 21]], 2.6, 1.6)] });
const papan = [bidang([3.2, 4.4], [20.9, 4.1], [20.6, 22.3], [3.5, 22.5]), bidang([6.8, 4.5], [17.2, 4.5], [16.4, 8.5], [7.6, 8.6])];
const jepit = [bidang([8, 3.9], [10.2, 3.8], [10.8, 1.6], [13.3, 1.5], [14, 3.7], [16, 3.8], [15.3, 7.2], [8.7, 7.3])];
export const ClipboardList = buat("DaftarTugas", { isi: [...papan, celah([6.4, 12], [17.6, 11.8], 1.9), celah([6.4, 15.5], [17.6, 15.3], 1.9), celah([6.4, 19], [13.6, 18.8], 1.9)], aksen: jepit });
export const ClipboardCheck = buat("TugasSelesai", { isi: [...papan, bidang([6.6, 15.2], [8.6, 13.5], [10.8, 16], [15.8, 10.4], [17.8, 12], [11, 20])], aksen: jepit });
export const ClipboardPaste = ClipboardList;
export const NotebookPen = buat("Catatan", { isi: [bidang([3.6, 2.2], [17, 1.9], [17.1, 7.4], [9.6, 15.2], [8.9, 19.6], [13.4, 19], [17.2, 15.2], [17, 22.2], [3.4, 22.4]), celah([6.2, 6.4], [14.6, 6.2], 1.7), celah([6.2, 10], [11.6, 9.8], 1.7)],
  aksen: [bidang([19.8, 6.4], [22.6, 9.2], [13.6, 17.9], [10.5, 18.4], [11.1, 15.4])] });
export const MessageSquareText = buat("Balasan", { isi: [bidang([1.8, 3.2], [22.3, 2.9], [21.9, 17.2], [11.6, 17.4], [5.4, 22.4], [6, 17.5], [2.2, 17.4]), celah([5.4, 7.9], [18.6, 7.7], 1.9), celah([5.4, 12.3], [14.6, 12.1], 1.9)] });
export const CalendarDays = buat("Tanggal", { isi: [bidang([2.6, 4.6], [21.5, 4.3], [21.2, 21.8], [2.9, 22]), bidang([4.8, 9.4], [19.3, 9.2], [19.1, 19.7], [5, 19.8])],
  gores: [toreh([[7.2, 1.6], [7.4, 6.4]], 2.5, 1.9), toreh([[16.8, 1.4], [16.6, 6.2]], 1.9, 2.5), bidang([6.9, 11.2], [9.3, 11], [9.4, 13.4], [7, 13.5]), bidang([10.9, 11.1], [13.2, 11], [13.3, 13.3], [11, 13.4]), bidang([6.9, 15.6], [9.2, 15.4], [9.4, 17.8], [7, 17.9])],
  aksen: [bidang([14.4, 14.4], [18.1, 14.2], [18.2, 18], [14.6, 18.1])] });
export const BadgeCheck = buat("CapSah", { isi: [bidang([12, 1.2], [14.8, 3.6], [18.5, 3], [19.3, 6.7], [22.7, 8.4], [21, 11.9], [22.6, 15.4], [19.3, 17.2], [18.4, 20.9], [14.8, 20.3], [12, 22.8], [9.1, 20.4], [5.5, 21], [4.7, 17.2], [1.3, 15.5], [2.9, 12], [1.4, 8.5], [4.7, 6.8], [5.6, 3.1], [9.2, 3.7]),
  bidang([6.9, 12.5], [8.9, 10.7], [11, 13.1], [15.5, 7.9], [17.4, 9.5], [11.1, 17])] });
export const LockKeyhole = buat("Gembok", { isi: [bidang([3.2, 10.4], [20.9, 10.1], [20.6, 22.2], [3.5, 22.4]), bidang([10.2, 15], [12.1, 13.2], [14, 14.9], [13, 16.9], [13.6, 19.8], [10.6, 19.8], [11.2, 17])],
  gores: [toreh([[6.9, 11.4], [6.9, 6.6], [9.4, 3.2], [14.4, 3.1], [17.1, 6.4], [17.2, 11.4]], 2.1, 3)] });
export const Info = buat("Info", { isi: [bulatan(12, 12, 10.2), bidang([10.3, 5.6], [13.5, 5.3], [13.7, 8.3], [10.4, 8.5]), bidang([9.4, 10.4], [13.7, 10.1], [13.5, 16.6], [15, 16.8], [14.8, 18.7], [9.2, 18.8], [9.1, 16.9], [10.5, 16.7], [10.6, 12.3], [9.3, 12.2])] });
/** Kentongan kecil berbentuk lonceng. Pemberitahuan. */
export const Bell = buat("Lonceng", { isi: [bulat([2.4, 18.2], [5, 15], [5.6, 8.8], [8.6, 4.4], [12.2, 3.3], [15.6, 4.4], [18.5, 8.8], [19.2, 15], [21.7, 18], [12, 18.7]), celah([9.4, 7], [7.8, 15.4], 1.5, 0.4)],
  gores: [toreh([[12.3, 1], [12.1, 4.6]], 1.8, 2.8)], aksen: [bulatan(12.2, 21.2, 2.3, 1.6)] });
export const FlaskConical = buat("Simulasi", { isi: [bidang([8.9, 3.6], [15.2, 3.4], [15.1, 9.2], [21.9, 20.4], [20.3, 22.5], [3.7, 22.6], [2.2, 20.5], [9, 9.3]), bidang([11, 5.2], [13.1, 5.1], [13.1, 9.9], [15.1, 13.3], [8.9, 13.4], [11.1, 9.9])],
  gores: [toreh([[7.2, 2.5], [16.9, 2.3]], 1.7, 2.5)], aksen: [bulatan(10, 17.8, 1.5), bulatan(14.6, 19, 1.1)] });
export const Eraser = buat("Hapus", { isi: [bidang([13.9, 2.2], [21.9, 9.7], [11.4, 20.6], [7, 20.7], [2, 15.5]), celah([8, 10.8], [15.2, 17.6], 1.8)], gores: [toreh([[8.6, 21.3], [21.8, 21]], 1.7, 2.6)] });
export const ChartPie = buat("Donat", { isi: [bidang([10.6, 3.2], [10.9, 13], [19.9, 16.6], [16.4, 20.8], [10.6, 22.2], [4.8, 19.6], [1.8, 13.8], [3.2, 7.4])], aksen: [garis([[13.2, 1.7], ...lentur([[13.2, 1.7], [18.6, 3.9], [22, 8.4], [22.1, 14.4]]), [13.4, 10.9]])] });
export const ChartNoAxesColumn = buat("Batang", { isi: [bidang([2.6, 13.4], [7.2, 13], [7, 21.8], [2.8, 22]), bidang([9.7, 7.6], [14.3, 7.3], [14.2, 21.8], [9.8, 21.9])], aksen: [bidang([16.8, 2.4], [21.4, 2], [21.2, 21.7], [17, 21.9])] });

/* Akun */
export const LogOut = buat("Keluar", { isi: [bidang([2.4, 2.4], [12.4, 2], [12.3, 6], [9.9, 6.2], [9.9, 4.5], [5, 4.6], [5.1, 19.3], [10, 19.4], [9.9, 17.6], [12.3, 17.8], [12.5, 22], [2.6, 21.8])],
  gores: [toreh([[8.2, 12.3], [20.2, 11.9]], 1.5, 2.9), toreh([[15, 6.2], [22.4, 12.4]], 1.3, 3), toreh([[15.2, 17.9], [22.4, 11.5]], 1.3, 3)] });
export const KeyRound = buat("Kunci", { isi: [bulatan(7.6, 15.8, 5.9), bulatan(6.6, 16.9, 2)], gores: [toreh([[10.8, 12.8], [21.4, 2.6]], 3.4, 2.4), toreh([[17, 6.6], [20.6, 10]], 2.7, 2), toreh([[13.4, 9.8], [16.4, 12.8]], 2.6, 1.9)] });
export const Trash2 = buat("Buang", { isi: [bidang([4.2, 7.6], [19.9, 7.4], [18.4, 22.2], [5.8, 22.4]), celah([9, 10.4], [9.6, 19.6], 1.7), celah([15, 10.3], [14.5, 19.5], 1.7)], gores: [toreh([[2.4, 5.3], [21.6, 5]], 1.8, 2.7), toreh([[8.6, 2.7], [15.6, 2.5]], 2.4, 1.8)] });
export const Eye = buat("Lihat", { isi: [garis([...lentur([[0.9, 12.3], [6, 6.4], [12.1, 4.5], [18.2, 6.3], [23.2, 11.8]]), ...lentur([[23.2, 11.8], [18, 17.6], [12, 19.4], [5.8, 17.7], [0.9, 12.3]])]), bulatan(12, 12, 4.7)], aksen: [bulatan(12, 12, 2.7)] });
export const EyeOff = buat("Sembunyi", { gores: [toreh([[1.2, 9], [6.4, 13.6], [12, 15], [17.8, 13.5], [22.9, 8.8]], 1.6, 2.6), toreh([[6, 14], [3.8, 18.2]], 2.4, 1.3), toreh([[12, 15.4], [12, 20.2]], 2.6, 1.4), toreh([[18, 14], [20.3, 18]], 2.4, 1.3)] });

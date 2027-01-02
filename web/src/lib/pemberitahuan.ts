import type { Approval } from "./types";

/** Status pemberitahuan di peramban ini. Angka lonceng menghitung yang belum dilihat, tanda "Baru" yang belum dibaca. */
export type Catatan = { dilihat: string[]; dibaca: string[] };
const kosong: Catatan = { dilihat: [], dibaca: [] };
const tempat = (akun: string) => "siapeudr:pemberitahuan:" + akun;

/** Tiap keputusan punya kode acak dari server, jadi sesi demo, akun, tahap, dan revisi lain tidak tertukar. */
export const kunci = (a: Approval) => [a.id, a.gate, a.revision].join("/");

export function bacaCatatan(akun: string): Catatan {
  try {
    const isi = JSON.parse(localStorage.getItem(tempat(akun)) ?? "null");
    const daftar = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    return isi ? { dilihat: daftar(isi.dilihat), dibaca: daftar(isi.dibaca) } : kosong;
  } catch {
    return kosong;
  }
}

/** Menandai dilihat atau dibaca. Yang dibaca pasti sudah dilihat. */
export function tandai(catatan: Catatan, jenis: keyof Catatan, daftar: Approval[]): Catatan {
  const tambah = (lama: string[]) => [...new Set([...lama, ...daftar.map(kunci)])].slice(-60);
  return { dilihat: tambah(catatan.dilihat), dibaca: jenis === "dibaca" ? tambah(catatan.dibaca) : catatan.dibaca };
}

export function simpanCatatan(akun: string, catatan: Catatan) {
  try {
    localStorage.setItem(tempat(akun), JSON.stringify(catatan));
  } catch {
    // Penyimpanan peramban ditutup. Status tetap berlaku sampai halaman dimuat ulang.
  }
}

// Sesi demo daring: akun pengurus atau demo sekali klik. Kata sandi hanya lewat isi permintaan ke origin yang sama.
import { ApiError, type UserMe } from "@/lib/types";
import { ONLINE_LAB } from "./http-client";

async function kirim<T>(path: string, body?: object, method = "POST"): Promise<T> {
  if (!ONLINE_LAB) throw new ApiError(403, "Akun hanya tersedia di demo daring.");
  let res: Response;
  try {
    res = await fetch("/auth/" + path, { method, credentials: "same-origin", cache: "no-store", redirect: "error",
      ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) } : {}) });
  } catch {
    throw new ApiError(0, "Server belum menjawab. Tunggu sebentar lalu coba lagi.");
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, typeof data?.detail === "string" ? data.detail
      : "Periksa isian. Nama pengguna 3 sampai 32 huruf atau angka, kata sandi minimal 10 karakter.");
  }
  return data as T;
}

/** Orang yang masuk berganti, jadi data milik sesi sebelumnya dibuang dari layar. */
async function berganti(path: string, body?: object) {
  const user = await kirim<UserMe>(path, body);
  window.dispatchEvent(new Event("siapeudr:signed-out"));
  return user;
}
export const bukaDemo = () => berganti("demo");
export const masuk = (username: string, password: string) => berganti("masuk", { username, password });
export const daftar = (isi: { username: string; password: string; name: string; cooperative: string }) => berganti("daftar", isi);
export const keluar = () => kirim<null>("keluar");
export const simpanProfil = (name: string, cooperative: string) => kirim<UserMe>("profil", { name, cooperative });
export const gantiSandi = (password: string, new_password: string) => kirim<UserMe>("sandi", { password, new_password });
export const hapusAkun = (password: string) => kirim<null>("hapus", { password });
export const ulangSimulasi = () => kirim<null>("ulang");
export type InfoSesi = { persistent: boolean; joined_at: string | null; quota: { left: number; limit: number } };
export const infoSesi = () => kirim<InfoSesi>("sesi", undefined, "GET");
export const infoAkun = () => kirim<{ persistent: boolean }>("info", undefined, "GET");

/** Hanya alamat di dalam aplikasi, agar tautan masuk tidak bisa dipakai untuk mengalihkan orang ke situs lain. */
export function tujuanAman(raw: string | null) {
  return raw && /^\/(ringkasan|stok|kebun|pesanan|tugas|agen|akun)(?=[/?]|$)[\w\-./?=&%]*$/.test(raw) ? raw : "/ringkasan";
}

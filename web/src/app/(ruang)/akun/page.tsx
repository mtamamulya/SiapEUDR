"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { Sandi } from "@/components/Sandi";
import { Landmark, Trash2 } from "@/components/ikon";
import { Heading } from "@/components/workspace/Common";
import { gantiSandi, hapusAkun, simpanProfil } from "@/lib/api/akun";
import { ONLINE_LAB } from "@/lib/api/http-client";
import { ApiError, type UserMe } from "@/lib/types";

function Bagian({ judul, tombol, pesan, kirim, bahaya, children }: {
  judul: string; tombol: string; pesan: string; kirim: (isi: FormData) => Promise<UserMe | null>; bahaya?: boolean; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [hasil, setHasil] = useState<{ ok: boolean; teks: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setHasil(undefined);
    try {
      const user = await kirim(new FormData(form));
      if (!user) return window.location.assign("/");
      window.dispatchEvent(new CustomEvent("siapeudr:profile", { detail: user }));
      form.querySelectorAll<HTMLInputElement>("[data-sandi]").forEach((el) => { el.value = ""; });
      setHasil({ ok: true, teks: pesan });
    } catch (e) {
      setHasil({ ok: false, teks: e instanceof ApiError ? e.message : "Belum tersimpan. Coba lagi." });
    }
    setBusy(false);
  }
  return (
    <form className="g-panel k-bagian" onSubmit={submit}>
      <h2>{judul}</h2>
      {children}
      <div className="k-kirim">
        <button className={"g-btn" + (bahaya ? " k-bahaya" : " g-primary")} disabled={busy}>
          {bahaya && <Trash2 />}{busy ? "Memproses…" : tombol}
        </button>
        {hasil && <p role={hasil.ok ? "status" : "alert"} className={hasil.ok ? "is-ok" : "is-gagal"}>{hasil.teks}</p>}
      </div>
    </form>
  );
}

export default function AkunPage() {
  const user = useSession();
  if (!user) return null;
  const teks = (isi: FormData, nama: string) => String(isi.get(nama) ?? "");
  return (
    <div className="workspace k-akun">
      <Heading title={user.account ? "Akun" : "Sesi demo"} subtitle={<><Landmark size={16} /> {user.cooperative_name}</>} />
      {ONLINE_LAB && user.account ? (
        <div className="k-kisi">
          <Bagian judul="Profil" tombol="Simpan profil" pesan="Profil tersimpan."
            kirim={(isi) => simpanProfil(teks(isi, "name").trim(), teks(isi, "cooperative").trim())}>
            <label>Nama pengguna<input value={user.username ?? ""} readOnly /></label>
            <label>Nama<input name="name" defaultValue={user.name} autoComplete="name" required minLength={2} maxLength={60} /></label>
            <label>Nama koperasi<input name="cooperative" defaultValue={user.cooperative_name} required minLength={2} maxLength={60} /></label>
          </Bagian>
          <Bagian judul="Ganti kata sandi" tombol="Ganti kata sandi" pesan="Kata sandi diganti. Perangkat lain perlu masuk lagi."
            kirim={(isi) => gantiSandi(teks(isi, "lama"), teks(isi, "baru"))}>
            <Sandi name="lama" label="Kata sandi sekarang" autoComplete="current-password" />
            <Sandi name="baru" label="Kata sandi baru" autoComplete="new-password" baru />
          </Bagian>
          <Bagian judul="Hapus akun" tombol="Hapus akun" pesan="" bahaya kirim={(isi) => hapusAkun(teks(isi, "password"))}>
            <p>Akun, sesi di semua perangkat, dan simulasi yang sedang berjalan langsung dihapus dan tidak bisa dikembalikan.</p>
            <Sandi name="password" label="Kata sandi" autoComplete="current-password" />
          </Bagian>
        </div>
      ) : (
        <section className="g-panel k-bagian">
          <h2>Kamu memakai demo tanpa akun</h2>
          <p>Simulasi ini hanya terlihat di peramban ini dan dilepas setelah dua jam tidak dipakai. Dengan akun, kamu bisa
            memakai nama dan koperasimu sendiri serta membuka simulasi yang sama dari perangkat lain selama masih berjalan.</p>
          {ONLINE_LAB && <div className="k-kirim"><Link className="g-btn g-primary" href="/masuk?mode=daftar">Buat akun</Link></div>}
        </section>
      )}
    </div>
  );
}

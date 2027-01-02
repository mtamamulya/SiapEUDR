"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "@/components/ikon";
import { Sandi } from "@/components/Sandi";
import { daftar, infoAkun, masuk, tujuanAman } from "@/lib/api/akun";
import { ONLINE_LAB } from "@/lib/api/http-client";
import { ApiError } from "@/lib/types";
import { TombolDemo } from "./TombolDemo";

export function Masuk() {
  const params = useSearchParams(), router = useRouter();
  const [baru, setBaru] = useState(params.get("mode") === "daftar");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sementara, setSementara] = useState(false);
  const tujuan = tujuanAman(params.get("lanjut"));
  useEffect(() => {
    let live = true;
    if (ONLINE_LAB) infoAkun().then((info) => { if (live) setSementara(!info.persistent); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const isi = new FormData(event.currentTarget), teks = (nama: string) => String(isi.get(nama) ?? "");
    setBusy(true);
    setError("");
    try {
      const username = teks("username").trim().toLowerCase();
      if (baru) await daftar({ username, password: teks("password"), name: teks("name").trim(), cooperative: teks("cooperative").trim() });
      else await masuk(username, teks("password"));
      router.replace(tujuan, { transitionTypes: ["maju"] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Belum bisa masuk. Coba lagi.");
      setBusy(false);
    }
  }
  return (
    <div className="p-masuk g-shell">
      <div className="p-masuk-gambar" aria-hidden />
      <main className="p-masuk-isi">
        <Link className="g-link p-kembali" href="/" transitionTypes={["mundur"]}><ArrowLeft size={16} /> Halaman depan</Link>
        <h1>{baru ? "Buat akun pengurus koperasi" : "Masuk ke SiapEUDR"}</h1>
        {ONLINE_LAB && <div className="p-pilih" role="group" aria-label="Pilih masuk atau daftar">
          <button type="button" aria-pressed={!baru} onClick={() => { setBaru(false); setError(""); }}>Masuk</button>
          <button type="button" aria-pressed={baru} onClick={() => { setBaru(true); setError(""); }}>Daftar</button>
        </div>}
        {ONLINE_LAB ? <form onSubmit={submit} key={baru ? "daftar" : "masuk"} className="p-form">
          {baru && <>
            <label>Nama<input name="name" autoComplete="name" required minLength={2} maxLength={60} /></label>
            <label>Nama koperasi<input name="cooperative" autoComplete="organization" required minLength={2} maxLength={60} /></label>
          </>}
          <label>Nama pengguna
            <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32}
              pattern="\s*[A-Za-z0-9_.\-]+\s*" title="Huruf, angka, titik, garis bawah, atau tanda hubung" />
          </label>
          <Sandi key={String(baru)} name="password" label="Kata sandi" baru={baru} autoComplete={baru ? "new-password" : "current-password"} />
          {error && <p role="alert" className="is-gagal">{error}</p>}
          <button className="p-tbl p-hijau" disabled={busy}>
            {busy ? (baru ? "Membuat akun…" : "Memeriksa…") : baru ? "Buat akun" : "Masuk"}
          </button>
          {baru && sementara && <p className="p-catatan">Server demo ini belum punya penyimpanan tetap, jadi akun baru hilang saat server dimulai ulang.</p>}
        </form> : <p className="p-catatan">Akun hanya tersedia di versi daring.</p>}
        <div className="p-demo">
          <p>Cuma mau mencoba? Demo terbuka tanpa akun.</p>
          <TombolDemo tujuan={tujuan} className="p-tbl">Buka demo</TombolDemo>
        </div>
      </main>
    </div>
  );
}

"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight } from "@/components/ikon";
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
        <Image src="/assets/gayo/mark.svg" width={44} height={44} alt="" priority />
        <h1>{baru ? "Buat akun pengurus" : "Masuk ke SiapEUDR"}</h1>
        <div className="p-demo">
          <p><strong>Cuma mau mencoba?</strong> Buka demo tanpa mengisi apa pun.</p>
          <TombolDemo tujuan={tujuan} className="g-btn">Buka demo</TombolDemo>
        </div>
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
          <button className="g-btn g-primary" disabled={busy}>
            {busy ? (baru ? "Membuat akun…" : "Memeriksa…") : baru ? "Buat akun" : "Masuk"} <ArrowRight />
          </button>
          {baru && sementara && <p className="p-catatan">Server demo ini belum punya penyimpanan tetap, jadi akun baru hilang saat server dimulai ulang.</p>}
        </form> : <p className="p-catatan">Akun hanya tersedia di versi daring.</p>}
        {ONLINE_LAB && <p className="p-ganti">{baru ? "Sudah punya akun?" : "Belum punya akun?"}{" "}
          <button type="button" className="g-link" onClick={() => { setBaru(!baru); setError(""); }}>{baru ? "Masuk" : "Buat akun"}</button></p>}
      </main>
    </div>
  );
}

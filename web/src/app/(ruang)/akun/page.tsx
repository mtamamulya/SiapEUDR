"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSession } from "@/components/AppShell";
import { Tahapan } from "@/components/agent/AgentWorkspace";
import { hasil, izin, langkah, tahap } from "@/components/agent/aktivitas";
import { Sandi } from "@/components/Sandi";
import { ArrowRight, ChevronDown, Trash2 } from "@/components/ikon";
import { destination } from "@/components/overview/shared";
import { Heading, useResource } from "@/components/workspace/Common";
import { readAgent, type Snapshot } from "@/lib/api/agent";
import { gantiSandi, hapusAkun, infoSesi, simpanProfil, type InfoSesi } from "@/lib/api/akun";
import { AGENT_LAB, ONLINE_LAB } from "@/lib/api/http-client";
import { formatDateId, formatKg } from "@/lib/format";
import { ApiError, type UserMe } from "@/lib/types";

const muatAgen = () => readAgent();
const muatSesi = () => infoSesi();
const teks = (isi: FormData, nama: string) => String(isi.get(nama) ?? "");

function Isian({ tombol, pesan, kirim, bahaya, children }: {
  tombol: string; pesan: string; kirim: (isi: FormData) => Promise<UserMe | null>; bahaya?: boolean; children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [kabar, setKabar] = useState<{ ok: boolean; teks: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setKabar(undefined);
    try {
      const user = await kirim(new FormData(form));
      if (!user) return window.location.assign("/");
      window.dispatchEvent(new CustomEvent("siapeudr:profile", { detail: user }));
      form.querySelectorAll<HTMLInputElement>("[data-sandi]").forEach((el) => { el.value = ""; });
      setKabar({ ok: true, teks: pesan });
    } catch (e) {
      setKabar({ ok: false, teks: e instanceof ApiError ? e.message : "Belum tersimpan. Coba lagi." });
    }
    setBusy(false);
  }
  return (
    <form className="k-bagian" onSubmit={submit}>
      {children}
      <div className="k-kirim">
        <button className={"g-btn" + (bahaya ? " k-bahaya" : " g-primary")} disabled={busy}>
          {bahaya && <Trash2 />}{busy ? "Memproses…" : tombol}
        </button>
        {kabar && <p role={kabar.ok ? "status" : "alert"} className={kabar.ok ? "is-ok" : "is-gagal"}>{kabar.teks}</p>}
      </div>
    </form>
  );
}

function Identitas({ user, sesi }: { user: UserMe; sesi?: InfoSesi }) {
  const inisial = user.name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join("").toUpperCase();
  const gabung = sesi?.joined_at && new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" })
    .format(new Date(sesi.joined_at));
  return <section className="g-panel" aria-label="Identitas">
    <div className="k-siapa">
      <span aria-hidden>{inisial}</span>
      <div><h2>{user.name}</h2><p>{user.account ? "@" + user.username : "Demo tanpa akun"}</p></div>
    </div>
    <dl className="k-rinci">
      <div><dt>Koperasi</dt><dd>{user.cooperative_name}</dd></div>
      <div><dt>Peran</dt><dd>{user.role === "FIELD" ? "Petugas lapangan" : "Pengurus"}</dd></div>
      {user.account && gabung && <div><dt>Bergabung</dt><dd>{gabung}</dd></div>}
    </dl>
  </section>;
}

function Pesanan({ data }: { data: Snapshot }) {
  const { order } = data, step = izin(data);
  const siap = step >= 2 ? order.target_kg : data.available, persen = Math.min(100, Math.floor(siap * 100 / order.target_kg));
  return <section className="g-panel k-kerja" aria-label="Pesanan berjalan">
    <header>
      <div><h2>Pesanan {order.buyer_alias}, {destination(order.country)}</h2><p>{tahap(data)}. Tenggat {formatDateId(order.due_on)}.</p></div>
      <Link className="g-btn" href="/agen">Buka asisten <ArrowRight /></Link>
    </header>
    <div className="k-kilo">
      <p><span><b>{formatKg(siap)}</b> {step >= 2 ? "teralokasi" : "siap"} dari {formatKg(order.target_kg)}</span><b>{persen}%</b></p>
      <div className="k-batang" aria-hidden><i style={{ width: persen + "%" }} /></div>
    </div>
    <Tahapan step={step} />
  </section>;
}

function Aktivitas({ data }: { data: Snapshot }) {
  return <section className="g-panel k-kartu k-jejak">
    <div className="g-flex"><h2>Aktivitas terakhir</h2><Link className="g-link" href="/agen#aktivitas">Lihat semua</Link></div>
    <ol>{data.events.slice(-4).reverse().map((e) => {
      const [nama, Ikon] = langkah(e);
      return <li key={e.seq}><Ikon size={20} /><div><strong>{nama}</strong><small>{hasil(e)}</small></div></li>;
    })}</ol>
  </section>;
}

function Kuota({ sesi, aktif }: { sesi: InfoSesi; aktif: boolean }) {
  const { left, limit } = sesi.quota;
  return <section className="g-panel k-kartu">
    <h2>Kuota Gemini</h2>
    {aktif ? <>
      <p className="k-sisa"><b>{left}</b> dari {limit} permintaan tersisa</p>
      <div className="k-batang" aria-hidden><i style={{ width: left * 100 / limit + "%" }} /></div>
      <p>Satu rencana agen memakai empat permintaan. Saat kuota habis, aturan lokal tetap bisa dipakai.</p>
    </> : <p>Gemini belum aktif di server ini. Asisten memakai aturan lokal.</p>}
  </section>;
}

export default function AkunPage() {
  const user = useSession();
  const agen = useResource(muatAgen), sesi = useResource(muatSesi);
  if (!user) return null;
  const punya = ONLINE_LAB && user.account;
  return (
    <div className="workspace k-akun">
      <Heading title={user.account ? "Akun" : "Sesi demo"} subtitle={punya ? "Identitas, pesanan berjalan, dan keamanan" : "Identitas dan pesanan berjalan"} />
      <div className="k-tata">
        <div>
          <Identitas user={user} sesi={sesi.data} />
          {AGENT_LAB && agen.data && <><Pesanan data={agen.data} /><Aktivitas data={agen.data} /></>}
          {agen.failed && !agen.data && <p role="alert">Pesanan belum dapat dimuat. <button className="g-link" onClick={agen.retry}>Coba lagi</button></p>}
        </div>
        <div>
          {!punya && <section className="g-panel k-kartu">
            <h2>Simpan dengan akun sendiri</h2>
            <p>Simulasi demo hanya terlihat di peramban ini dan dilepas setelah dua jam tidak dipakai. Dengan akun, kamu bisa
              memakai nama dan koperasimu serta melanjutkan dari perangkat lain.</p>
            {ONLINE_LAB && <div className="k-kirim"><Link className="g-btn g-primary" href="/masuk?mode=daftar">Daftar</Link>
              <Link className="g-btn" href="/masuk">Masuk</Link></div>}
          </section>}
          {punya && <section className="g-panel k-kartu">
            <h2>Ubah profil</h2>
            <Isian tombol="Simpan profil" pesan="Profil tersimpan."
              kirim={(isi) => simpanProfil(teks(isi, "name").trim(), teks(isi, "cooperative").trim())}>
              <label>Nama<input name="name" defaultValue={user.name} autoComplete="name" required minLength={2} maxLength={60} /></label>
              <label>Nama koperasi<input name="cooperative" defaultValue={user.cooperative_name} required minLength={2} maxLength={60} /></label>
            </Isian>
          </section>}
          {sesi.data && agen.data && <Kuota sesi={sesi.data} aktif={Boolean(agen.data.gemini_model)} />}
          {punya && <section className="g-panel k-kartu k-aman">
            <h2>Keamanan</h2>
            {sesi.data && !sesi.data.persistent && <p>Server ini belum punya penyimpanan tetap. Akun hilang saat server dimulai ulang.</p>}
            <details>
              <summary>Ganti kata sandi <ChevronDown size={18} /></summary>
              <Isian tombol="Ganti kata sandi" pesan="Kata sandi diganti. Perangkat lain perlu masuk lagi."
                kirim={(isi) => gantiSandi(teks(isi, "lama"), teks(isi, "baru"))}>
                <Sandi name="lama" label="Kata sandi sekarang" autoComplete="current-password" />
                <Sandi name="baru" label="Kata sandi baru" autoComplete="new-password" baru />
              </Isian>
            </details>
            <details>
              <summary>Hapus akun <ChevronDown size={18} /></summary>
              <Isian tombol="Hapus akun" pesan="" bahaya kirim={(isi) => hapusAkun(teks(isi, "password"))}>
                <p>Akun, sesi di semua perangkat, dan simulasi yang sedang berjalan langsung dihapus dan tidak bisa dikembalikan.</p>
                <Sandi name="password" label="Kata sandi" autoComplete="current-password" />
              </Isian>
            </details>
          </section>}
        </div>
      </div>
    </div>
  );
}

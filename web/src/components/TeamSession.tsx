"use client";

import { useState, useRef } from "react";
import { TEAM_DEMO, loginTeam, logoutTeam, previewBatch, confirmBatch, type Batch } from "@/lib/api/team";
import { ApiError, type UserMe } from "@/lib/types";
import { validateSession } from "@/lib/access";
import { parseImportErrors, type ImportRowError } from "@/lib/validation";
import { formatKg } from "@/lib/format";

export function TeamLogin({onReady}:{onReady:(person:UserMe)=>void}) {
  const [busy, setBusy]=useState(false);
  const [error, setError]=useState("");
  return <section className="workspace g-panel w-team-login">
    <header className="g-heading w-heading">
      <div><h1>SiapEUDR</h1><p>{TEAM_DEMO ? "Server tim · Data sintetis" : "Ruang koperasi"}</p></div>
    </header>
    <form className="w-team-form" onSubmit={async event=>{
      event.preventDefault();
      if (busy) return;
      const form=event.currentTarget;
      const input=new FormData(form);
      setBusy(true);
      try {
        const user=await loginTeam(input);
        onReady(validateSession(user, TEAM_DEMO));
      } catch (e) {
        setError(e instanceof ApiError && e.status===403 ? e.message :
          "Gagal masuk. Periksa akun, kode koperasi dan layanan API.");
      } finally { form.reset(); setBusy(false); }
    }}>
      <label>Kode koperasi<input className="w-input" name="coop_code" required maxLength={64} /></label>
      <label>Nama pengguna<input className="w-input" name="username" autoComplete="username" required maxLength={64}/></label>
      <label>Kata sandi<input className="w-input" name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>
      {error && <p role="alert">{error}</p>}
      <button className="g-btn g-primary" disabled={busy}>{busy ? "Memeriksa sesi…" : "Masuk"}</button>
    </form>
  </section>;
}

export function SignOut() {
  return <button className="g-btn" onClick={()=>void logoutTeam().catch(()=>{
    window.alert("Sesi lokal ditutup. Pencabutan sesi server belum terkonfirmasi.");
  })}>Keluar</button>;
}

export function TeamImport() {
  const [batch,setBatch]=useState<Batch>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [rowErrors,setRowErrors]=useState<ImportRowError[]>([]);
  const key=useRef("");
  return <section className="w-team-form">
    <h3>Impor sintetis ke server tim</h3>
    <p>Gunakan berkas contoh saja. Pratinjau server mengunggah data. Konfirmasi terpisah diperlukan untuk mengubah stok.</p>
    <form className="w-team-form" onChange={()=>{key.current="";setBatch(undefined);setMessage("");setRowErrors([]);}}
      onSubmit={async event=>{
        event.preventDefault();
        if (busy) return;
        const data=new FormData(event.currentTarget);
        const file=data.get("harvest_csv");
        if (file instanceof File && !file.name) data.delete("harvest_csv");
        key.current ||= crypto.randomUUID();
        setBusy(true);
        setRowErrors([]);
        try {
          if (!batch) {
            setBatch(await previewBatch(data,key.current));
            key.current="";
          } else {
            const saved=await confirmBatch(batch,key.current);
            setMessage(saved.added_lots+" lot ditambahkan · "+formatKg(saved.added_kg)+". Muat ulang untuk melihat stok.");
            setBatch(undefined);
            key.current="";
          }
        } catch(e) {
          if (e instanceof ApiError && e.status===422) {
            const parsed=parseImportErrors(e.details);
            setRowErrors(parsed);
            setMessage(parsed.length
              ? e.message+" ("+parsed.length+" galat ditemukan)."
              : e.message);
          } else {
            setMessage(e instanceof ApiError?e.message:"Impor belum terkonfirmasi. Coba lagi dengan berkas yang sama.");
            if(e instanceof ApiError && e.status===409) { setBatch(undefined); key.current=""; }
          }
        } finally { setBusy(false); }
      }}>
      <fieldset disabled={busy} className="w-team-form">
        <label>Stok CSV<input type="file" name="stock_csv" accept=".csv" required/></label>
        <label>Kebun GeoJSON<input type="file" name="plots_geojson" accept=".geojson,.json" required/></label>
        <label>Riwayat panen CSV (opsional)<input type="file" name="harvest_csv" accept=".csv"/></label>
      </fieldset>
      {batch && <p className="tabular-nums">{batch.lot_count} lot · {batch.plot_count} kebun · {formatKg(batch.received_kg)}</p>}
      <button className="g-btn g-primary" disabled={busy}>{batch ? "Konfirmasi impor" : "Unggah untuk pratinjau"}</button>
      {message && <p role={rowErrors.length?"alert":"status"} className={rowErrors.length?"w-invalid":""}>{message}</p>}
      {rowErrors.length>0 && (
        <div className="w-preview" tabIndex={0} role="region" aria-label="Daftar galat impor per baris">
          <table>
            <thead>
              <tr>
                <th>Berkas</th>
                <th>Baris</th>
                <th>Pesan kesalahan</th>
              </tr>
            </thead>
            <tbody>
              {rowErrors.map((err,idx)=>(
                <tr key={idx}>
                  <td>{err.file}</td>
                  <td className="tabular-nums">{err.line ?? "—"}</td>
                  <td>{err.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </form>
  </section>;
}

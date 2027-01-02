"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, ClipboardList, MessageSquareText } from "@/components/ikon";
import type { Command, Engine, Snapshot } from "@/lib/api/agent";
import { formatDateId, formatKg } from "@/lib/format";
import { EngineSwitch } from "./EngineSwitch";

type Props = {data: Snapshot; busy: boolean; run: (command: Command) => void; engine: Engine; choose: (value: Engine) => void};
const proofStatus = {PENDING_REVIEW: "Perlu validasi", ACCEPT: "Diterima", REJECT: "Dikembalikan"};

export function countProofs(data: Snapshot) {
  const lots = data.cases.flatMap(c => c.lot_ids);
  return {total: lots.length, accepted: lots.filter(lot => data.proofs[lot] === "ACCEPT").length,
    pending: lots.filter(lot => data.proofs[lot] === "PENDING_REVIEW").length};
}

function ReplyCheck({data, run, busy, engine, choose}: Props) {
  const open = data.cases.flatMap(c => c.lot_ids).filter(code => data.proofs[code] !== "ACCEPT").sort();
  const result = data.clarification;
  const [lot, setLot] = useState(result && open.includes(result.lot) ? result.lot : open[0]);
  const [reply, setReply] = useState("");
  const [pin, setPin] = useState(false);
  const field = data.action === "FIELD_TASK";
  return <section className="g-panel a-compose" aria-labelledby="a-reply"><fieldset className="a-clarify" disabled={busy}>
    <h2 id="a-reply"><MessageSquareText size={20} aria-hidden />Tafsirkan balasan petani</h2>
    <EngineSwitch data={data} engine={engine} choose={choose} busy={busy} label="Pembaca balasan petani" />
    <label>{field ? "Lot dalam tugas lapangan" : "Lot dalam kontak simulasi"}
      <select value={lot} onChange={e => { setLot(e.target.value); setPin(false); setReply(""); }}>
        {open.map(code => <option key={code}>{code}</option>)}
      </select>
    </label>
    <label>Balasan sintetis tanpa data pribadi
      <textarea maxLength={500} value={reply} placeholder="Misalnya, surat baru bisa saya serahkan minggu depan…"
        onChange={e => setReply(e.target.value)} />
    </label>
    {lot === "L085" && <label className="a-pin"><input type="checkbox" checked={pin}
      onChange={e => setPin(e.target.checked)} /> Sertakan pin simulasi R02 untuk pemeriksaan peta lokal</label>}
    <p className="a-note">{engine === "gemini" ? "Balasan sintetis dan ringkasan kasus dikirim ke Google tanpa koordinat pin." :
      "Aturan lokal hanya membantu klarifikasi lokasi. " + (data.gemini_model ? "Pilih Gemini untuk balasan yang lebih bebas." : "Gemini belum dikonfigurasi di server.")}</p>
    <div className="a-actions">
      <button className="g-btn" disabled={!reply.trim() || (engine === "gemini" && !data.gemini_model)}
        onClick={() => run({action: field ? "INSPECT" : "INSPECT_CONTACT", lots: [lot], reply, engine, sample_pin: pin})}>
        {engine === "gemini" ? "Periksa dengan Gemini" : "Periksa secara lokal"}
      </button>
      <button className="g-link" onClick={() => setReply(pin ? "Ini pin dari ponsel saya. Kayaknya tadi masih di rumah." :
        lot === "L089" ? "Saya belum bisa menyerahkan surat sebelum minggu depan." :
        "Titik kemarin tempat jemur, kebun saya di seberang sungai.")}>
        Isi contoh
      </button>
    </div>
    {result && result.lot === lot && <div role="status">
      <p><strong>{result.lot} · {result.flag_old_pin ? "Tinjau pin lama" : "Hasil pemeriksaan terakhir"}</strong><br />{result.summary}</p>
      {result.pin_inside !== null && <p>Peta lokal · Pin uji {result.pin_inside ? "di dalam" : "di luar"} poligon.</p>}
      {result.follow_up && <p>{result.follow_up}</p>}
      {result.question && <p>Draf klarifikasi · “{result.question}”</p>}
      <p className="a-note">{result.model ?? "Aturan lokal"} · {result.action} · Poligon dan stok tetap. Kontak baru perlu G1 tersendiri.</p>
    </div>}
  </fieldset></section>;
}

function CaseList({data, run, busy}: Omit<Props, "engine" | "choose">) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const count = countProofs(data);
  const active = data.stage === "WAITING_DATA";
  const lots = data.cases.flatMap(c => c.lot_ids);
  const missing = active ? lots.filter(lot => !data.proofs[lot] || data.proofs[lot] === "REJECT") : [];
  const pending = active ? lots.filter(lot => data.proofs[lot] === "PENDING_REVIEW") : [];
  return <section className="g-panel" aria-label="Daftar tindak lanjut petani"><fieldset className="a-recommend" disabled={busy}>
    <div className="a-kicker"><ClipboardList size={17} aria-hidden />{data.action === "FIELD_TASK" ? "Tugas lapangan" : "Kontak simulasi"}
      <span>{data.order.buyer_alias} · Tenggat {formatDateId(data.order.due_on)}</span></div>
    <h2>{count.accepted} dari {count.total} bukti diterima</h2>
    <p>{active ? pending.length ? "Cocokkan bukti dengan lot, lalu terima atau kembalikan dengan alasan." :
      "Bukti dari petani belum lengkap. Stok siap hanya bertambah setelah pengurus menerima bukti." :
      "Tindak lanjut untuk pesanan ini sudah ditutup. Keputusan berikutnya ada di Asisten AI."}</p>
    {pending.length > 0 && <label className="a-all"><input type="checkbox" checked={chosen.length === pending.length}
      onChange={e => setChosen(e.target.checked ? pending : [])} /> Pilih semua bukti yang perlu validasi</label>}
    <div className="a-checks">{data.cases.map(row => row.lot_ids.map(lot => {
      const status = data.proofs[lot];
      return <label key={lot}>
        {pending.length > 0 && <input type="checkbox" disabled={status !== "PENDING_REVIEW"}
          checked={chosen.includes(lot) || status === "ACCEPT"}
          onChange={e => setChosen(e.target.checked ? [...chosen, lot] : chosen.filter(code => code !== lot))} />}
        <span><strong>{row.farmer_id}</strong> · {lot} · {formatKg(row.potential_kg)}</span>
        <small className={"a-proof is-" + (status ?? "NONE").toLowerCase()}>{proofStatus[status] ?? "Belum masuk"}</small>
      </label>;
    }))}</div>
    {pending.length > 0 && <>
      <label className="a-reason">Alasan keputusan
        <input value={reason} maxLength={250} onChange={e => setReason(e.target.value)} placeholder="Contoh, bukti simulasi cocok dengan lot." />
      </label>
      <div className="a-actions">
        <button className="g-btn g-primary" disabled={!chosen.length || !reason.trim()}
          onClick={() => run({action: "ACCEPT", lots: chosen, reason})}><Check />Terima {chosen.length} bukti</button>
        <button className="g-btn" disabled={!chosen.length || !reason.trim()}
          onClick={() => run({action: "RETURN", lots: chosen, reason})}>Kembalikan</button>
      </div>
    </>}
    <div className="a-actions">
      {missing.length > 0 && <button className="g-btn" onClick={() => run({action: "SUBMIT", lots: missing})}>
        Simulasikan {missing.length} bukti masuk</button>}
      {!active && <Link className="g-btn g-primary" href="/agen">Lanjut ke Asisten AI <ArrowRight /></Link>}
    </div>
  </fieldset></section>;
}

export function FollowUps(props: Props) {
  const {data} = props;
  if (!data.action) return <section className="g-panel a-recommend" aria-label="Daftar tindak lanjut petani">
    <h2>Belum ada tugas lapangan</h2>
    <p>{data.gate?.gate === "G1" ? "Tugas dibuat setelah pengurus menyetujui tindak lanjut (G1). Agen mengusulkan " + data.cases.length + " petani untuk dihubungi." :
      "Tidak ada tindak lanjut yang disetujui untuk pesanan ini."}</p>
    <div className="a-actions"><Link className="g-btn g-primary" href="/agen">{data.gate?.gate === "G1" ? "Tinjau usulan di Asisten AI" : "Buka Asisten AI"} <ArrowRight /></Link></div>
  </section>;
  const open = data.stage === "WAITING_DATA";
  return <div className={open ? "a-layout" : undefined}>
    <CaseList {...props} />
    {open && <aside className="a-single"><ReplyCheck {...props} /></aside>}
  </div>;
}

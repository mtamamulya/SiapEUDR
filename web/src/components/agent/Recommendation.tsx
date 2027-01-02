"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, ChevronDown, Download, FileText, MapPinned, Sparkles } from "@/components/ikon";
import { fileURL, type Command, type Engine, type Snapshot } from "@/lib/api/agent";
import { formatDateId, formatIdr, formatKg } from "@/lib/format";
import { countProofs } from "./FollowUps";

type Props = {data: Snapshot; busy: boolean; run: (command: Command) => void};
const strategy = {INCLUSIVE: "Inklusif", FAST: "Cepat", BALANCED: "Seimbang"};

function Cases({data}: {data: Snapshot}) {
  return <details className="a-cases">
    <summary>Lihat {data.cases.length} petani dan lot prioritas <ChevronDown size={17} /></summary>
    <p>Urutan prioritas agen untuk melengkapi bukti asal sebelum {formatDateId(data.order.due_on)}.</p>
    {data.cases.map(row => <div key={row.farmer_id} className="g-flex">
      <b>{row.farmer_id}</b><Link className="g-link" href={"/stok?lot=" + encodeURIComponent(row.lot_ids[0])}>{row.lot_ids.join(", ")}</Link>
      <span>{formatKg(row.potential_kg)}</span></div>)}
  </details>;
}

function Progress({data}: {data: Snapshot}) {
  const count = countProofs(data);
  return <>
    <h2>{count.pending ? count.pending + " bukti perlu diperiksa" : "Menunggu bukti dari petani"}</h2>
    <p><b>{count.accepted} dari {count.total} bukti diterima.</b> {data.action === "FIELD_TASK" ? "Satu tugas lapangan disetujui." :
      "Kontak disimulasikan tanpa mengirim pesan."} Stok siap hanya bertambah setelah pengurus menerima bukti.</p>
    <p>{data.available < data.order.target_kg ? "Masih kurang " + formatKg(data.order.target_kg - data.available) +
      " untuk pesanan ini. Agen menyusun pilihan lot setelah stok cukup." : "Stok sudah cukup."}</p>
    <div className="a-actions"><Link className="g-btn g-primary" href="/tugas">Buka tugas petani <ArrowRight /></Link></div>
  </>;
}

function Plans({data, run}: Props) {
  const {selected: plan, delta, order} = data;
  if (!plan) return null;
  return <>
    <h2>Alokasikan {formatKg(plan.kg)} dari {plan.farmer_count} petani</h2>
    <p>{plan.reasons.join(" ")} Biaya {formatIdr(plan.cost_idr)} dari anggaran {formatIdr(order.budget_idr ?? 0)}.</p>
    {delta && <p className="a-note">Rencana baru · {formatIdr(delta.selisih_biaya_idr)} dan {delta.selisih_petani} petani dibanding sebelumnya. Keluar {delta.lot_keluar.join(", ") || "–"}. Masuk {delta.lot_masuk.join(", ") || "–"}. Izin lama tidak berlaku.</p>}
    <div className="a-table"><table>
      <thead><tr><th>Strategi</th><th>Petani</th><th>Siap</th><th>Biaya</th></tr></thead>
      <tbody>{data.plans.map(option => <tr key={option.strategies.join()} className={option.strategies.includes(order.priority) ? "is-picked" : ""}>
        <th>{option.strategies.includes(order.priority) && <Check size={15} aria-label="Usulan aktif" />}{option.strategies.map(s => strategy[s]).join(" / ")}</th>
        <td>{option.farmer_count}</td><td>{formatDateId(option.ready_on)}</td><td>{formatIdr(option.cost_idr)}</td>
      </tr>)}</tbody>
    </table></div>
    <details className="a-cases"><summary>{plan.lot_ids.length} lot usulan · {formatKg(data.inventory.held)} tetap ditahan<ChevronDown size={17} /></summary>
      <p>{plan.lot_ids.join(", ")}</p>
    </details>
    {data.reserve_date && <>
      <p>{plan.ready_on === order.due_on ? "Jadwal ini tidak menyisakan hari cadangan." : "Tinjau jarak waktu antara kesiapan dan tenggat."}</p>
      <button className="g-link" onClick={() => run({action: "REQUEST_RESERVE"})}>Minta cadangan satu hari <ArrowRight size={16} /></button>
    </>}
  </>;
}

function Package({data}: {data: Snapshot}) {
  const published = data.stage === "PUBLISHED";
  const plan = data.selected;
  if (!plan || !data.package) return null;
  return <>
    <h2>{published ? "Paket simulasi siap diunduh" : data.stage === "PRIVATE" ? "Paket tetap privat" : "Tinjau paket sebelum diterbitkan"}</h2>
    <p>Revisi {data.package.revision} · {plan.lot_ids.length} lot · {data.package.plots} kebun · {formatKg(plan.kg)}. {published ?
      "Penerbitan hanya berlaku di lab ini." : "Unduhan terkunci sampai G3 disetujui. Tidak ada berkas yang dikirim keluar."}</p>
    {Object.entries(data.package.files).map(([name, file]) => <div className="a-file" key={name}>
      {name.endsWith(".pdf") ? <FileText /> : <MapPinned />}
      <span>{name}<small>{Math.ceil(file.bytes / 1024)} KB · SHA-256 {file.sha256.slice(0, 10)}…</small></span>
      {published && <a className="g-link" href={fileURL(data.order, name)}><Download size={16} /> Unduh</a>}
    </div>)}
    <details className="a-cases"><summary>Isi alokasi · {formatIdr(plan.cost_idr)}<ChevronDown size={17} /></summary><p>{plan.lot_ids.join(", ")}</p></details>
  </>;
}

export function Recommendation(props: Props & {engine: Engine}) {
  const {data, busy, run, engine} = props;
  const {gate, stage, order} = data;
  const [decline, setDecline] = useState(false);
  const [reason, setReason] = useState("");
  const potential = data.cases.reduce((sum, c) => sum + c.potential_kg, 0);
  const field = gate?.mode === "FIELD";
  // Gemini menyusun paling banyak dua rencana pengganti. Sesudahnya aturan lokal berlaku.
  const replan = engine === "gemini" && gate?.gate === "G1" && gate.revision < 3;
  const stopped = data.events.at(-1);
  const approve = gate?.gate === "G1" ? field ? "Setujui tugas lapangan" : "Setujui kontak simulasi"
    : gate?.gate === "G2" ? "Setujui alokasi" : gate?.gate === "CONFIRM_DATE" ? "Konfirmasi tenggat" : "Terbitkan di lab";
  const reject = gate?.gate === "G1" ? field && !replan ? "Tolak tugas" : "Tolak & ubah rencana"
    : gate?.gate === "G2" ? "Tolak & hitung ulang" : gate?.gate === "CONFIRM_DATE" ? "Pertahankan tanggal" : "Tetap privat";
  return <fieldset className="a-recommend" disabled={busy}>
    <div className="a-kicker"><Sparkles size={17} aria-hidden />{gate?.gate === "G3" || data.package ? "Paket pesanan" : "Rekomendasi agen"}
      {gate && <span>{gate.gate === "CONFIRM_DATE" ? "Tenggat" : gate.gate} · Revisi {gate.revision}</span>}
    </div>
    {stage === "WAIT_G1" && <>
      <h2>{field ? "Tugaskan satu petugas lapangan" : "Minta bukti dari " + data.cases.length + " petani"}</h2>
      <p>{gate?.model ? gate.reason : field ? "Usulan kontak ditolak. Agen menyusun satu tugas berisi " + data.cases.length + " kasus dan menunggu persetujuan baru." :
        "Agen menemukan " + formatKg(potential) + " kopi yang masih kurang bukti. Jika semuanya valid, stok siap mencapai " +
        formatKg(data.available + potential) + " dan target terpenuhi."}</p>
      {gate?.model && <p>Jika semua bukti valid, stok siap mencapai {formatKg(data.available + potential)}.</p>}
      <p className="a-risk"><b>{formatKg(data.inventory.held)} tetap ditahan</b> untuk pemeriksaan terpisah.</p>
      <Cases data={data} />
      <p className="a-note">{replan ? "Belum ada tindakan yang dijalankan. Jika ditolak, Gemini membaca alasanmu dan menyusun rencana lain." : field ? "Belum ada tugas yang dibuat. Tolak untuk menghentikan tindak lanjut." :
        "Kontak hanya disimulasikan. Jika ditolak, agen akan mengusulkan tugas lapangan."}</p>
    </>}
    {stage === "WAITING_DATA" && <Progress data={data} />}
    {stage === "WAIT_G2" && <Plans {...props} />}
    {stage === "WAIT_CONFIRM_DATE" && data.reserve_date && <>
      <h2>Majukan tenggat ke {formatDateId(data.reserve_date)}?</h2>
      <p>Tenggat saat ini {formatDateId(order.due_on)}. Setelah konfirmasi, agen menghitung ulang pilihan lot untuk empat hari dan meminta G2 baru.</p>
    </>}
    {stage === "ALLOCATED" && <>
      <h2>Alokasi disetujui</h2>
      <p>{formatKg(order.target_kg)} terkunci untuk {order.buyer_alias}. Sisa stok siap koperasi {formatKg(data.inventory.ready)}. Tinjau paket privat sebelum G3.</p>
      <button className="g-btn g-primary" onClick={() => run({action: "PREVIEW"})}>Siapkan pratinjau <ArrowRight /></button>
    </>}
    {data.package && <Package data={data} />}
    {stage === "BLOCKED" && <><h2>Agen menunggu arahan baru</h2>{stopped?.tool === "ask_manager" && <p><b>{stopped.reason}</b></p>}<p>Tidak ada tindakan aktif. Tinjau aktivitas atau konfirmasi ulang contoh DE-01 di panel instruksi.</p></>}
    {gate && (decline ? <>
      <label className="a-reason">Alasan keputusan
        <input maxLength={250} value={reason} onChange={e => setReason(e.target.value)} placeholder={replan ? "Misalnya, F085 sedang di luar kota" : "Jelaskan alasan kepada agen"} />
      </label>
      {replan && <p className="a-note">Alasan ini dikirim ke Google. Jangan tulis data pribadi.</p>}
      <div className="a-actions">
        <button className="g-btn g-primary" disabled={!reason.trim()} onClick={() => run({action: "REJECT", reason, ...(replan ? {engine} : {})})}>{reject}</button>
        <button className="g-btn" onClick={() => setDecline(false)}>Batal</button>
      </div>
    </> : <div className="a-actions">
      <button className="g-btn g-primary" onClick={() => run({action: "APPROVE"})}><Check />{approve}</button>
      <button className="g-btn" onClick={() => setDecline(true)}>{reject}</button>
    </div>)}
  </fieldset>;
}

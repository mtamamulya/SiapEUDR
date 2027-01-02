"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, ChevronDown, Download, FileText, MapPinned, Sparkles } from "lucide-react";
import { fileURL, type Command, type Engine, type Snapshot } from "@/lib/api/agent";
import { formatDateId, formatIdr, formatKg } from "@/lib/format";

type Props = {data: Snapshot; busy: boolean; run: (command: Command) => void; engine: Engine};
const strategy = {INCLUSIVE: "Inklusif", FAST: "Cepat", BALANCED: "Seimbang"};
const proofStatus = {PENDING_REVIEW: "Perlu validasi", ACCEPT: "Diterima", REJECT: "Dikembalikan"};

function Cases({data}: {data: Snapshot}) {
  return <details className="a-cases">
    <summary>Lihat {data.cases.length} petani dan lot prioritas <ChevronDown size={17} /></summary>
    <p>Urutan prioritas agen untuk melengkapi bukti asal sebelum {formatDateId(data.order.due_on)}.</p>
    {data.cases.map(row => <div key={row.farmer_id} className="g-flex">
      <b>{row.farmer_id}</b><Link className="g-link" href={"/stok?lot=" + encodeURIComponent(row.lot_ids[0])}>{row.lot_ids.join(", ")}</Link>
      <span>{formatKg(row.potential_kg)}</span></div>)}
  </details>;
}

function ReplyCheck({data, run, engine}: Props) {
  const open = data.cases.flatMap(c => c.lot_ids).filter(code => data.proofs[code] !== "ACCEPT").sort();
  const result = data.clarification;
  const [lot, setLot] = useState(result && open.includes(result.lot) ? result.lot : open[0]);
  const [reply, setReply] = useState("");
  const [pin, setPin] = useState(false);
  const field = data.action === "FIELD_TASK";
  return <details className="a-cases a-clarify" open>
    <summary>Tafsirkan balasan petani <ChevronDown size={17} /></summary>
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
      "Aturan lokal hanya membantu klarifikasi lokasi. Ubah pembaca di panel instruksi untuk memakai Gemini."}</p>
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
  </details>;
}

function Evidence({data, run, busy, engine}: Props) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const lots = data.cases.flatMap(c => c.lot_ids);
  const missing = lots.filter(lot => !data.proofs[lot] || data.proofs[lot] === "REJECT");
  const pending = lots.filter(lot => data.proofs[lot] === "PENDING_REVIEW");
  return <>
    <h2>{pending.length ? "Periksa bukti yang masuk" : "Menunggu kelengkapan bukti"}</h2>
    <p>{data.action === "FIELD_TASK" ? "Satu tugas lapangan disetujui." : "Kontak disimulasikan tanpa mengirim pesan."} Stok siap hanya bertambah setelah pengurus menerima bukti.</p>
    <ReplyCheck data={data} run={run} busy={busy} engine={engine} />
    {missing.length > 0 && <button className="g-btn" onClick={() => run({action: "SUBMIT", lots: missing})}>
      Simulasikan {missing.length} bukti masuk</button>}
    {pending.length > 0 && <label className="a-all"><input type="checkbox" checked={chosen.length === pending.length}
      onChange={e => setChosen(e.target.checked ? pending : [])} /> Pilih semua bukti tertunda</label>}
    <div className="a-checks">{data.cases.map(row => row.lot_ids.map(lot => {
      const status = data.proofs[lot];
      return <label key={lot}>
        <input type="checkbox" disabled={status !== "PENDING_REVIEW"} checked={chosen.includes(lot) || status === "ACCEPT"}
          onChange={e => setChosen(e.target.checked ? [...chosen, lot] : chosen.filter(code => code !== lot))} />
        <span><strong>{lot}</strong> · {row.farmer_id} · {formatKg(row.potential_kg)}</span>
        <small>{proofStatus[status] ?? "Belum masuk"}</small>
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

export function Recommendation(props: Props) {
  const {data, busy, run} = props;
  const {gate, stage, order} = data;
  const [decline, setDecline] = useState(false);
  const [reason, setReason] = useState("");
  const potential = data.cases.reduce((sum, c) => sum + c.potential_kg, 0);
  const field = gate?.mode === "FIELD";
  const approve = gate?.gate === "G1" ? field ? "Setujui tugas lapangan" : "Setujui kontak simulasi"
    : gate?.gate === "G2" ? "Setujui alokasi" : gate?.gate === "CONFIRM_DATE" ? "Konfirmasi tenggat" : "Terbitkan di lab";
  const reject = gate?.gate === "G1" ? field ? "Tolak tugas" : "Tolak & ubah rencana"
    : gate?.gate === "G2" ? "Tolak & hitung ulang" : gate?.gate === "CONFIRM_DATE" ? "Pertahankan tanggal" : "Tetap privat";
  return <fieldset className="a-recommend" disabled={busy}>
    <div className="a-kicker"><Sparkles size={17} aria-hidden />{gate?.gate === "G3" || data.package ? "Paket pesanan" : "Rekomendasi agen"}
      {gate && <span>{gate.gate === "CONFIRM_DATE" ? "Tenggat" : gate.gate} · Revisi {gate.revision}</span>}
    </div>
    {stage === "WAIT_G1" && <>
      <h2>{field ? "Tugaskan satu petugas lapangan" : "Minta bukti dari " + data.cases.length + " petani"}</h2>
      <p>{field ? "Usulan kontak ditolak. Agen menyusun satu tugas berisi " + data.cases.length + " kasus dan menunggu persetujuan baru." :
        "Agen menemukan " + formatKg(potential) + " kopi yang masih kurang bukti. Jika semuanya valid, stok siap mencapai " +
        formatKg(data.available + potential) + " dan target terpenuhi."}</p>
      <p className="a-risk"><b>{formatKg(data.inventory.held)} tetap ditahan</b> untuk pemeriksaan terpisah.</p>
      <Cases data={data} />
      <p className="a-note">{field ? "Belum ada tugas yang dibuat. Tolak untuk menghentikan tindak lanjut." :
        "Kontak hanya disimulasikan. Jika ditolak, agen akan mengusulkan tugas lapangan."}</p>
    </>}
    {stage === "WAITING_DATA" && <Evidence {...props} />}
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
    {stage === "BLOCKED" && <><h2>Agen menunggu arahan baru</h2><p>Tidak ada tindakan aktif. Tinjau aktivitas atau konfirmasi ulang contoh DE-01 di panel instruksi.</p></>}
    {gate && (decline ? <>
      <label className="a-reason">Alasan keputusan
        <input maxLength={250} value={reason} onChange={e => setReason(e.target.value)} placeholder="Jelaskan alasan kepada agen" />
      </label>
      <div className="a-actions">
        <button className="g-btn g-primary" disabled={!reason.trim()} onClick={() => run({action: "REJECT", reason})}>{reject}</button>
        <button className="g-btn" onClick={() => setDecline(false)}>Batal</button>
      </div>
    </> : <div className="a-actions">
      <button className="g-btn g-primary" onClick={() => run({action: "APPROVE"})}><Check />{approve}</button>
      <button className="g-btn" onClick={() => setDecline(true)}>{reject}</button>
    </div>)}
  </fieldset>;
}

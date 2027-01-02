import { CalendarDays, ClipboardList, FileCheck2, FileText, GitBranch, MapPinned, PackageSearch, RefreshCw, Workflow } from "@/components/ikon";
import type { Snapshot } from "@/lib/api/agent";
import type { TraceEvent } from "@/lib/trace";
import { formatKg } from "@/lib/format";

const tools = {
  get_inventory: ["Memeriksa stok", PackageSearch],
  check_documents: ["Meninjau bukti asal", FileCheck2],
  inspect_reply: ["Menafsirkan balasan petani", MapPinned],
  check_forest_overlap: ["Memeriksa peta kebun", MapPinned],
  draft_recovery: ["Menyusun tindak lanjut", GitBranch],
  propose_contact: ["Mengusulkan kontak petani", GitBranch],
  propose_field_visit: ["Mengusulkan kunjungan petugas", GitBranch],
  ask_manager: ["Meminta arahan pengurus", ClipboardList],
  optimize_order: ["Menghitung kombinasi lot", Workflow],
  preview_package: ["Menyiapkan berkas", FileText],
  compare_plans: ["Membandingkan rencana", GitBranch],
  FIELD_TASK: ["Membuat tugas lapangan", ClipboardList],
  SIMULATED_CONTACT_BATCH: ["Menyimulasikan kontak", ClipboardList],
  resume: ["Melanjutkan pemeriksaan", RefreshCw],
  G1: ["Keputusan tindak lanjut", ClipboardList],
  G2: ["Keputusan alokasi", ClipboardList],
  CONFIRM_DATE: ["Konfirmasi tenggat", CalendarDays],
  G3: ["Keputusan penerbitan", FileCheck2],
} as const;

const results: Record<string, string> = {APPROVE: "Disetujui pengurus.", REJECT: "Ditolak pengurus.",
  REQUEST_RESERVE: "Pengurus meminta cadangan satu hari."};

/** Nama dan ikon satu langkah agen. */
export const langkah = (event: TraceEvent) => tools[event.tool as keyof typeof tools] ?? [event.tool, Workflow] as const;
export const hasil = (event: TraceEvent) => results[event.result_code]
  ?? event.summary.replace(/\b(\d+) kg/g, (_, kg) => formatKg(Number(kg)));

/** Keadaan sesi agen dalam beberapa kata. */
export function tahap(data: Snapshot) {
  return data.paused ? "Agen dijeda" : data.inspecting ? "Agen sedang bekerja" :
    data.gate ? data.gate.gate === "CONFIRM_DATE" ? "Konfirmasi tenggat" : "Menunggu " + data.gate.gate
    : data.stage === "WAITING_DATA" ? Object.values(data.proofs).includes("PENDING_REVIEW") ? "Perlu validasi" : "Menunggu bukti"
    : data.stage === "PUBLISHED" ? "Paket terbit"
    : data.stage === "ALLOCATED" ? "Lot teralokasi" : data.stage === "PRIVATE" ? "Paket privat" : "Perlu arahan";
}

/** Banyaknya izin yang sudah diberikan, dari G1 sampai G3. */
export function izin({ order, stage, action }: Snapshot) {
  const allocated = order.status === "ALLOCATED" || order.status === "PUBLISHED";
  return allocated ? stage === "PUBLISHED" ? 3 : 2 : action ? 1 : 0;
}

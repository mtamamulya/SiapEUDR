import { IS_SYNTHETIC } from "@/lib/api";
import { workbook, type Sheet } from "./xlsx";

function saveFile(filename: string, blob: Blob) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export function downloadReport(name: string, ...sheets: Sheet[]) {
  const filename = "SiapEUDR-" + name + (IS_SYNTHETIC ? "-sintetis" : "") + ".xlsx";
  saveFile(filename, workbook(sheets, IS_SYNTHETIC));
}

export function downloadProof(id: string, file: Blob) {
  // Sesuai daftar format B03. Isi lampiran tetap utuh.
  const extension = new Map([["application/pdf", "pdf"], ["image/jpeg", "jpg"], ["image/png", "png"]])
    .get(file.type.split(";")[0]);
  if (!extension) throw Error("Jenis berkas bukti tidak didukung.");
  saveFile("bukti-" + id + "." + extension, file);
}

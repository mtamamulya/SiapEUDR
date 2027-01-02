// Ekspor tabel internal langsung di browser. Tidak ada unggahan, rumus atau tautan eksternal.
type Cell = string | number | null;
type Column = [label: string, width: number, format?: "number" | "date" | "rupiah"];

export interface Sheet {
  name: string;
  columns: Column[];
  rows: Cell[][];
  filter?: boolean;
  total?: boolean;
}

const encoder = new TextEncoder();
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// ZIP STORE untuk beberapa bagian XML yang dibuat aplikasi. Nama bagian selalu ASCII.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i;
  for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});

function zip(parts: Record<string, string>) {
  const files: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0, size = 0;
  for (const [path, source] of Object.entries(parts)) {
    const name = encoder.encode(path);
    const data = encoder.encode(xml + source);
    let crc = 0xffffffff;
    for (const b of data) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];

    // Header lokal dan direktori pusat memakai metode 0 dan tanggal DOS 1980-01-01.
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, ~crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    files.push(local.buffer, name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    entry.setUint32(42, offset, true);
    directory.push(entry.buffer, name);
    size += entry.byteLength + name.length;
    offset += local.byteLength + name.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  const count = Object.keys(parts).length;
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end.buffer], { type: mime });
}

function escapeText(text: string) {
  // Excel mengenali _xHHHH_ sebagai karakter khusus. Pertahankan bentuk literalnya.
  return text.replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/\r\n?/g, "\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

// Format tanggal memakai hari kalender UTC sehingga tidak bergeser mengikuti zona waktu pembaca.
function excelDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return null;
  const ms = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) return null;
  return ms / 86400000 + (value < "1900-03-01" ? 25568 : 25569);
}

function styles() {
  const fills = ["0D503F", "EFF6F3", "D6EADE"].map(color =>
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`);
  const fonts = ["192E28", "FFFFFF", "0D503F"].map((color, i) =>
    `<font>${i ? "<b/>" : ""}<sz val="10"/><color rgb="FF${color}"/><name val="Calibri"/></font>`);
  const xf = (font: number, fill: number, numFmt: number, align: string) =>
    `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${align === "general" ? 0 : fill === 2 ? 1 : 2}" xfId="0"
       applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1">
       <alignment horizontal="${align}" vertical="center" wrapText="1" indent="${align === "right" || align === "left" ? 1 : 0}"/></xf>`;
  const formats = [
    xf(0, 0, 0, "general"), xf(1, 2, 0, "center"),
    ...[0, 3, 4].flatMap(fill => [0, 3, 164, 165].map(num =>
      xf(fill === 4 ? 2 : 0, fill, num, num === 0 ? "left" : num === 164 ? "center" : "right"))),
  ];
  return `<styleSheet xmlns="${spreadsheet}">
    <numFmts count="2"><numFmt numFmtId="164" formatCode="dd mmm yyyy"/><numFmt numFmtId="165" formatCode="&quot;Rp&quot; #,##0"/></numFmts>
    <fonts count="3">${fonts.join("")}</fonts>
    <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join("")}</fills>
    <borders count="3"><border/><border><right style="thin"><color rgb="FFFFFFFF"/></right></border>
      <border><right style="thin"><color rgb="FFDAE6E1"/></right></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="${formats.length}">${formats.join("")}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;
}

function sheetXml({ columns, rows, filter = true, total }: Sheet) {
  // Seluruh laporan SiapEUDR memakai satu tabel per lembar dengan maksimal 26 kolom.
  if (!columns.length || columns.length > 26 || rows.length >= 1048576) throw Error("Ukuran tabel tidak didukung.");
  const letter = (i: number) => String.fromCharCode(65 + i);
  const range = `A1:${letter(columns.length - 1)}${rows.length + 1}`;
  const widths = columns.map(([, width], i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`);
  function row(values: Cell[], index: number) {
    if (values.length !== columns.length) throw Error("Jumlah nilai tidak cocok dengan judul kolom.");
    let lines = 1;
    const base = total && index === rows.length ? 10 : index % 2 ? 2 : 6;
    const cells = values.map((raw, i) => {
      const [, width, format] = columns[i];
      const ref = letter(i) + (index + 1);
      const date = index && format === "date" && typeof raw === "string" ? excelDate(raw) : null;
      const value = date ?? raw;
      if (value === null || value === "") return `<c r="${ref}" s="${base}"/>`;
      if (typeof value === "number") {
        if (!Number.isFinite(value)) throw Error("Nilai angka tidak valid.");
        const style = base + (date !== null ? 2 : format === "rupiah" ? 3 : 1);
        return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
      }
      const text = value.replace(/\r\n?/g, "\n");
      if (index) lines = Math.max(lines, text.split("\n").reduce((n, part) =>
        n + Math.max(1, Math.ceil(part.length / (width * 0.8))), 0));
      // inlineStr menyimpan catatan dan kode literal, termasuk awalan =, +, - atau @.
      return `<c r="${ref}" s="${index ? base : 1}" t="inlineStr"><is><t xml:space="preserve">${escapeText(text)}</t></is></c>`;
    });
    return `<row r="${index + 1}" ht="${index ? Math.min(409, 15 * lines + 4) : 26}" customHeight="1">${cells.join("")}</row>`;
  }
  const header = row(columns.map(([label]) => label), 0);
  return `<worksheet xmlns="${spreadsheet}">
    <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${range}"/>
    <sheetViews><sheetView showGridLines="0" workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
    </sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>
    <cols>${widths.join("")}</cols>
    <sheetData>${header}${rows.map((v, i) => row(v, i + 1)).join("")}</sheetData>
    ${filter && rows.length ? `<autoFilter ref="${range}"/>` : ""}
    <pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>
    <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
  </worksheet>`;
}

export function workbook(sheets: Sheet[], synthetic: boolean) {
  if (!sheets.length) throw Error("Tidak ada tabel untuk diunduh.");
  const types = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const names = sheets.map(s => escapeText(s.name + (synthetic ? " (simulasi)" : " (internal)")));
  const parts: Record<string, string> = {};
  const rels = (nodes: string) =>
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${nodes}</Relationships>`;
  parts["[Content_Types].xml"] = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="${types}.styles+xml"/>
    ${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${types}.worksheet+xml"/>`).join("")}
  </Types>`;
  parts["_rels/.rels"] = rels(`<Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/>`);
  parts["xl/_rels/workbook.xml.rels"] = rels(
    `<Relationship Id="styles" Type="${office}/styles" Target="styles.xml"/>` +
    names.map((_, i) => `<Relationship Id="rId${i+1}" Type="${office}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join(""));
  parts["xl/workbook.xml"] = `<workbook xmlns="${spreadsheet}" xmlns:r="${office}">
    <bookViews><workbookView/></bookViews>
    <sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets>
    <definedNames>${names.map((name, i) =>
      `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${name}'!$1:$1</definedName>`).join("")}</definedNames>
  </workbook>`;
  parts["xl/styles.xml"] = styles();
  sheets.forEach((sheet, i) => { parts[`xl/worksheets/sheet${i+1}.xml`] = sheetXml(sheet); });
  return zip(parts);
}

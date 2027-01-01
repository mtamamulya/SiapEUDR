export interface GeoFeatureProps {
  plot_code?: string;
  deed_ha?: number;
  synthetic?: boolean;
  [key: string]: unknown;
}

export interface GeoFeatureItem {
  type: "Feature";
  properties: GeoFeatureProps | null;
  geometry: {
    type: string;
    coordinates: unknown;
  } | null;
}

export interface GeoFeatureCollection {
  type: "FeatureCollection";
  name?: string;
  features: GeoFeatureItem[];
}

export interface GeoPreviewSummary {
  collection: GeoFeatureCollection;
  totalFeatures: number;
  validGeometryCount: number;
  missingPlotCodeCount: number;
  duplicatePlotCodes: string[];
  sampleRows: Array<{
    plotCode: string;
    deedHa: string;
    geometryType: string;
    synthetic: string;
  }>;
  warnings: string[];
}

export interface CsvPreviewSummary {
  headers: string[];
  totalRows: number;
  sampleRows: string[][];
  warnings: string[];
}

const VALID_GEOM_TYPES = new Set(["Polygon", "MultiPolygon"]);

// Prevent malformed coordinates from reaching Leaflet.
function validPolygon(value: unknown): boolean {
  if (!Array.isArray(value) || !value.length) return false;
  return value.every(
    (ring) =>
      Array.isArray(ring) &&
      ring.length >= 4 &&
      ring.every(
        (point) =>
          Array.isArray(point) &&
          Number.isFinite(point[0]) &&
          Math.abs(point[0]) <= 180 &&
          Number.isFinite(point[1]) &&
          Math.abs(point[1]) <= 90,
      ) &&
      ring[0][0] === ring.at(-1)[0] &&
      ring[0][1] === ring.at(-1)[1],
  );
}

export function validateGeoJsonText(text: string): GeoPreviewSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("File bukan JSON/GeoJSON yang valid (gagal dibaca).");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Isi GeoJSON harus berupa objek JSON.");
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.type !== "FeatureCollection" || !Array.isArray(obj.features)) {
    throw new Error('GeoJSON harus bertipe "FeatureCollection" dengan array "features".');
  }

  const warnings: string[] = [];
  const seenCodes = new Set<string>();
  const duplicates = new Set<string>();
  const nonPolygonTypes = new Set<string>();
  let validGeometryCount = 0;
  let missingPlotCodeCount = 0;

  const features: GeoFeatureItem[] = obj.features
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
    .map((f) => {
      const props =
        f.properties && typeof f.properties === "object" ? (f.properties as GeoFeatureProps) : null;
      const geom =
        f.geometry && typeof f.geometry === "object"
          ? (f.geometry as { type?: unknown; coordinates?: unknown })
          : null;

      const rawCode = String(props?.plot_code ?? "")
        .trim()
        .toUpperCase();
      if (!rawCode) {
        missingPlotCodeCount += 1;
      } else if (seenCodes.has(rawCode)) {
        duplicates.add(rawCode);
      } else {
        seenCodes.add(rawCode);
      }

      const geomType = typeof geom?.type === "string" ? geom.type : "";
      const coords = geom?.coordinates;
      const valid =
        geomType === "Polygon"
          ? validPolygon(coords)
          : geomType === "MultiPolygon" &&
            Array.isArray(coords) &&
            coords.length > 0 &&
            coords.every(validPolygon);
      if (valid) {
        validGeometryCount += 1;
      } else if (geomType && !VALID_GEOM_TYPES.has(geomType)) {
        nonPolygonTypes.add(geomType);
      }

      return {
        type: "Feature",
        properties: props,
        geometry:
          valid && geom && typeof geom.type === "string"
            ? { type: geom.type, coordinates: geom.coordinates }
            : null,
      };
    });

  if (features.length === 0) {
    warnings.push("FeatureCollection tidak memiliki fitur kebun.");
  }
  if (missingPlotCodeCount > 0) {
    warnings.push(`${missingPlotCodeCount} fitur belum memiliki properti plot_code.`);
  }
  if (duplicates.size > 0) {
    warnings.push(`Ditemukan plot_code duplikat: ${Array.from(duplicates).slice(0, 5).join(", ")}.`);
  }
  if (validGeometryCount < features.length) {
    warnings.push(
      `${features.length - validGeometryCount} fitur tidak memiliki geometri kebun Polygon/MultiPolygon yang valid.`,
    );
  }
  if (nonPolygonTypes.size > 0) {
    warnings.push(
      `Tipe non-poligon tidak dihitung sebagai geometri kebun: ${Array.from(nonPolygonTypes).sort().join(", ")}.`,
    );
  }

  const sampleRows = features.slice(0, 8).map((f) => {
    const props = f.properties;
    const deedVal = props?.deed_ha;
    return {
      plotCode: String(props?.plot_code ?? "").trim() || "(kosong)",
      deedHa:
        typeof deedVal === "number" && Number.isFinite(deedVal)
          ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(deedVal)} ha`
          : "Belum ada",
      geometryType: f.geometry?.type ?? "(tidak ada)",
      synthetic: props?.synthetic === true ? "Ya" : "Tidak tercatat",
    };
  });

  return {
    collection: {
      type: "FeatureCollection",
      name: typeof obj.name === "string" ? obj.name : undefined,
      features,
    },
    totalFeatures: features.length,
    validGeometryCount,
    missingPlotCodeCount,
    duplicatePlotCodes: Array.from(duplicates),
    sampleRows,
    warnings,
  };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvPreview(text: string): CsvPreviewSummary {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    throw new Error("File CSV kosong.");
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const dataLines = lines.slice(1);
  const warnings: string[] = [];

  const lowerHeaders = headers.map((h) => h.toLowerCase());
  const expectedAny = ["plot_code", "lot_code", "deed_ha", "weight_kg"];
  const foundExpected = expectedAny.filter((col) => lowerHeaders.includes(col));

  if (foundExpected.length === 0) {
    warnings.push("Header umum seperti plot_code, lot_code, deed_ha, atau weight_kg belum ditemukan.");
  }
  if (dataLines.length === 0) {
    warnings.push("CSV hanya berisi baris judul tanpa baris data.");
  }

  const sampleRows = dataLines.slice(0, 8).map((line) => {
    const cols = splitCsvLine(line);
    return headers.map((_, idx) => cols[idx] ?? "");
  });

  const mismatchCount = dataLines.filter((line) => splitCsvLine(line).length !== headers.length).length;
  if (mismatchCount > 0) {
    warnings.push(`${mismatchCount} baris memiliki jumlah kolom berbeda dari baris header.`);
  }

  return {
    headers,
    totalRows: dataLines.length,
    sampleRows,
    warnings,
  };
}

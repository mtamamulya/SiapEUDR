import type { CreateOrderInput } from "@/lib/types";

export interface GeoPin {
  lon: number;
  lat: number;
}

export interface ImportRowError {
  file: string;
  line: number | null;
  message: string;
}

export type OrderValidationErrors = Partial<Record<keyof CreateOrderInput, string>>;

const ORDER_FIELD_KEYS = new Set<keyof CreateOrderInput>([
  "buyer_alias",
  "country",
  "commodity",
  "grade",
  "target_kg",
  "budget_idr",
  "start_on",
  "due_on",
  "priority",
]);

function parseCoordinate(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Tolak koma atau format non-angka agar tidak salah baca bujur/lintang.
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number.NaN;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function validatePinInputs(
  lonRaw: string,
  latRaw: string
): { pin?: GeoPin; error?: string } {
  const hasLon = lonRaw.trim() !== "";
  const hasLat = latRaw.trim() !== "";
  if (!hasLon && !hasLat) return {};
  if (hasLon !== hasLat) {
    return {
      error: "Isi keduanya (bujur dan lintang), atau kosongkan keduanya.",
    };
  }
  const lon = parseCoordinate(lonRaw);
  const lat = parseCoordinate(latRaw);
  if (lon === null || lat === null || Number.isNaN(lon) || Number.isNaN(lat)) {
    return {
      error: "Gunakan format angka desimal dengan titik (contoh: 96.8010 dan 4.6210).",
    };
  }
  if (lon < -180 || lon > 180) {
    return { error: "Bujur (lon) harus di antara -180 dan 180." };
  }
  if (lat < -90 || lat > 90) {
    return { error: "Lintang (lat) harus di antara -90 dan 90." };
  }
  return { pin: { lon, lat } };
}

/**
 * Baca galat validasi impor dari `api/stock.py` + `domain/stock_import.py`:
 * `{ detail: { code: "INVALID_IMPORT", message, errors: [{ file, line, message }] } }`.
 */
export function parseImportErrors(detail: unknown): ImportRowError[] {
  if (!detail || typeof detail !== "object") return [];
  const rawErrors = (detail as { errors?: unknown }).errors;
  if (!Array.isArray(rawErrors)) return [];
  return rawErrors
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      file: typeof item.file === "string" && item.file.trim() ? item.file : "berkas",
      line:
        typeof item.line === "number" && Number.isInteger(item.line) && item.line > 0
          ? item.line
          : null,
      message:
        typeof item.message === "string" && item.message.trim()
          ? item.message
          : "Baris tidak valid.",
    }));
}

/**
 * Baca galat 422 pesanan dari:
 * 1. FastAPI standar (`POST /orders`): `{ detail: [{ loc: ["body", field], msg }] }`
 * 2. Custom `api/orders.py` (`PATCH /orders/{id}`): `{ detail: { errors: [{ loc: [field], msg }] } }`
 */
export function parseOrderFieldErrors(detail: unknown): {
  fields: OrderValidationErrors;
  general: string[];
} {
  const fields: OrderValidationErrors = {};
  const general: string[] = [];
  const list = Array.isArray(detail)
    ? detail
    : detail && typeof detail === "object" && Array.isArray((detail as { errors?: unknown }).errors)
      ? (detail as { errors: unknown[] }).errors
      : [];

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { loc?: unknown; msg?: unknown; message?: unknown };
    const msg =
      typeof rec.msg === "string" && rec.msg.trim()
        ? rec.msg
        : typeof rec.message === "string" && rec.message.trim()
          ? rec.message
          : "Masukan tidak valid.";
    const loc = Array.isArray(rec.loc) ? rec.loc : [];
    const fieldName = [...loc]
      .reverse()
      .find((part): part is string => typeof part === "string" && part !== "body");
    if (fieldName && ORDER_FIELD_KEYS.has(fieldName as keyof CreateOrderInput)) {
      fields[fieldName as keyof CreateOrderInput] = msg;
    } else {
      general.push(msg);
    }
  }
  return { fields, general };
}

/** Hapus pola token akses kasus (`24hex.64hex`) agar tidak bocor ke UI/error. */
export function sanitizeTokenError(message: string): string {
  return message.replace(/[a-f0-9]{24}\.[a-f0-9]{64}/gi, "[token]");
}

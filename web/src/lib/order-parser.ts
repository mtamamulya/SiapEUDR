import type { OrderPriority } from "@/lib/types";

export type WeightUnit = "kg" | "ton";

export interface ParsedOrderText {
  buyerAlias?: string;
  country?: string;
  commodity?: string;
  grade?: string;
  targetRaw?: string;
  weightUnit?: WeightUnit;
  budgetRaw?: string;
  startOn?: string;
  dueOn?: string;
  priority?: OrderPriority;
  notes: string[];
}

export function parseFlexibleNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(".") && cleaned.includes(",")) {
    // Format Indonesia: 1.234,5 -> 1234.5
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Pemisah ribuan titik: 10.000 -> 10000
    normalized = cleaned.replace(/\./g, "");
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

export function convertToKg(rawValue: string, unit: WeightUnit): number | null {
  const num = parseFlexibleNumber(rawValue);
  if (num === null || num <= 0) return null;
  return unit === "ton" ? Math.round(num * 1000) : Math.round(num);
}

export function parseBudgetIdr(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /^(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(miliar|milyar|juta|jt|ribu|rb)?$/i
  );
  if (!match) return null;

  const base = parseFlexibleNumber(match[1]);
  if (base === null || base <= 0) return null;

  const suffix = (match[2] ?? "").toLowerCase();
  let multiplier = 1;
  if (suffix === "miliar" || suffix === "milyar") multiplier = 1_000_000_000;
  else if (suffix === "juta" || suffix === "jt") multiplier = 1_000_000;
  else if (suffix === "ribu" || suffix === "rb") multiplier = 1_000;

  return Math.round(base * multiplier);
}

const idNumber = new Intl.NumberFormat("id-ID");

export function parseOrderText(text: string): ParsedOrderText {
  const result: ParsedOrderText = { notes: [] };
  const trimmed = text.trim();
  if (!trimmed) return result;

  const aliasMatch = trimmed.match(/\b([A-Za-z]{2}-\d{2,})\b/);
  if (aliasMatch) {
    result.buyerAlias = aliasMatch[1].toUpperCase();
    result.country = result.buyerAlias.slice(0, 2);
  } else if (/\bjerman\b/i.test(trimmed)) {
    result.country = "DE";
  }

  if (/\barabika\b/i.test(trimmed)) {
    result.commodity = "ARABIKA";
  } else if (/\brobusta\b/i.test(trimmed)) {
    result.commodity = "ROBUSTA";
  }

  const gradeMatch = trimmed.match(/\b(?:grade|mutu)\s+([abc])\b/i);
  if (gradeMatch) {
    result.grade = gradeMatch[1].toUpperCase();
  }

  const weightMatch = trimmed.match(
    /(\d+(?:[.,]\d+)*)\s*(ton|kg|kilogram)\b/i
  );
  if (weightMatch) {
    const unit: WeightUnit =
      weightMatch[2].toLowerCase() === "ton" ? "ton" : "kg";
    result.targetRaw = weightMatch[1];
    result.weightUnit = unit;
    const kg = convertToKg(weightMatch[1], unit);
    if (kg !== null) {
      result.notes.push(
        `Volume terbaca: ${weightMatch[1]} ${unit} = ${idNumber.format(kg)} kg.`
      );
    }
  }

  const budgetMatch =
    trimmed.match(
      /(?:anggaran|budget|pagu)\s*(?:maks(?:imal)?\s*)?(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(miliar|milyar|juta|jt|ribu|rb)?\b/i
    ) ??
    trimmed.match(
      /rp\.?\s*(\d+(?:[.,]\d+)*)\s*(miliar|milyar|juta|jt|ribu|rb)?\b/i
    );

  if (budgetMatch) {
    const expr = `${budgetMatch[1]}${budgetMatch[2] ? ` ${budgetMatch[2]}` : ""}`;
    const idr = parseBudgetIdr(expr);
    if (idr !== null) {
      result.budgetRaw = String(idr);
      result.notes.push(
        `Anggaran terbaca: ${expr} = Rp ${idNumber.format(idr)}.`
      );
    }
  }

  const startMatch = trimmed.match(
    /(?:mulai|start)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})/i
  );
  if (startMatch) {
    result.startOn = startMatch[1];
  }

  const dueMatch = trimmed.match(
    /(?:tenggat|batas|due|sampai)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})/i
  );
  if (dueMatch) {
    result.dueOn = dueMatch[1];
  }

  if (/\b(fast|cepat)\b/i.test(trimmed)) {
    result.priority = "FAST";
  } else if (/\b(balanced|seimbang)\b/i.test(trimmed)) {
    result.priority = "BALANCED";
  } else if (/\b(inclusive|inklusif)\b/i.test(trimmed)) {
    result.priority = "INCLUSIVE";
  }

  return result;
}
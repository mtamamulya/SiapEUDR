import type { OrderPriority, OrderStatus } from "@/lib/types";

const idNumber = new Intl.NumberFormat("id-ID");

export function formatKg(value: number): string {
  return `${idNumber.format(value)} kg`;
}

export function formatIdr(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDateId(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [year, month, day] = parts;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Draf",
  CHECKING: "Sedang diperiksa",
  WAITING_DATA: "Menunggu data",
  READY: "Siap dialokasikan",
  ALLOCATED: "Sudah teralokasi",
  PUBLISHED: "Sudah diterbitkan",
  BLOCKED: "Tertahan (perlu arahan)",
};

export const PRIORITY_LABEL: Record<OrderPriority, string> = {
  FAST: "Cepat (FAST)",
  BALANCED: "Seimbang (BALANCED)",
  INCLUSIVE: "Inklusif (INCLUSIVE)",
};
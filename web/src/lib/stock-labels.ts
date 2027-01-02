import type {
  GeoCheckStatus,
  LotItem,
  OrderStatus,
  StockGroup,
} from "@/lib/types";

export const STOCK_GROUPS: StockGroup[] = [
  "ready",
  "missing",
  "held",
  "allocated",
];

export const STOCK_GROUP_META: Record<
  StockGroup,
  {
    label: string;
    shortLabel: string;
    tag: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  ready: {
    label: "Siap dialokasikan",
    shortLabel: "Siap data",
    tag: "SIAP",
    badgeClass: "bg-[#ECF7F1] text-[#166534]",
    dotClass: "bg-[#1F4A3A]",
  },
  missing: {
    label: "Kurang bukti",
    shortLabel: "Kurang bukti",
    tag: "PERLU DATA",
    badgeClass: "bg-[#FDF5E8] text-[#9A5B13]",
    dotClass: "bg-[#C67D24]",
  },
  held: {
    label: "Ditahan",
    shortLabel: "Ditahan",
    tag: "DITAHAN",
    badgeClass: "bg-[#FCEEEE] text-[#9E352A]",
    dotClass: "bg-[#B91C1C]",
  },
  allocated: {
    label: "Sudah teralokasi",
    shortLabel: "Teralokasi",
    tag: "TERALOKASI",
    badgeClass: "bg-[#F1F3F6] text-[#334155]",
    dotClass: "bg-[#64748B]",
  },
};

function geoLabel(code: GeoCheckStatus, description: string) {
  return { label: code + " · " + description, shortLabel: code, description };
}

export const GEO_STATUS_META: Record<
  GeoCheckStatus,
  { label: string; shortLabel: string; description: string; badgeClass: string; dotClass: string }
> = {
  CLEAR: {
    ...geoLabel("CLEAR", "Tidak ada sinyal tahan"),
    badgeClass: "bg-[#ECF7F1] text-[#166534]",
    dotClass: "bg-[#1F4A3A]",
  },
  REVIEW: {
    ...geoLabel("REVIEW", "Perlu tinjauan"),
    badgeClass: "bg-[#FDF5E8] text-[#9A5B13]",
    dotClass: "bg-[#C67D24]",
  },
  UNKNOWN: {
    ...geoLabel("UNKNOWN", "Data belum penuh"),
    badgeClass: "bg-[#F1F3F6] text-[#334155]",
    dotClass: "bg-[#64748B]",
  },
};

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { badgeClass: string; dotClass: string }
> = {
  DRAFT: {
    badgeClass: "bg-[#F1F3F6] text-[#334155]",
    dotClass: "bg-[#64748B]",
  },
  CHECKING: {
    badgeClass: "bg-[#FDF5E8] text-[#9A5B13]",
    dotClass: "bg-[#C67D24]",
  },
  WAITING_DATA: {
    badgeClass: "bg-[#FDF5E8] text-[#9A5B13]",
    dotClass: "bg-[#C67D24]",
  },
  READY: {
    badgeClass: "bg-[#ECF7F1] text-[#166534]",
    dotClass: "bg-[#1F4A3A]",
  },
  ALLOCATED: {
    badgeClass: "bg-[#F1F3F6] text-[#334155]",
    dotClass: "bg-[#64748B]",
  },
  PUBLISHED: {
    badgeClass: "bg-[#ECF7F1] text-[#166534]",
    dotClass: "bg-[#1F4A3A]",
  },
  BLOCKED: {
    badgeClass: "bg-[#FCEEEE] text-[#9E352A]",
    dotClass: "bg-[#B91C1C]",
  },
};

export const EVIDENCE_STATUS_LABEL: Record<LotItem["evidence_status"], string> =
  {
    COMPLETE: "Lengkap",
    MISSING: "Kurang bukti",
    PENDING_REVIEW: "Menunggu tinjauan",
  };

export const EVIDENCE_STATUS_DOT: Record<LotItem["evidence_status"], string> = {
  COMPLETE: "bg-[#1F4A3A]",
  MISSING: "bg-[#C67D24]",
  PENDING_REVIEW: "bg-[#C67D24]",
};

export function isStockGroup(value: string | null): value is StockGroup {
  return value !== null && STOCK_GROUPS.includes(value as StockGroup);
}

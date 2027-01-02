import { ApiError, type OrderPriority, type OrderStatus } from "@/lib/types";
import type { OrderPlans } from "@/lib/api/team";
import { parseOrderFieldErrors, type OrderValidationErrors } from "@/lib/validation";

export type RevisionFailure =
  | { kind: "conflict"; dueOn: string; message: string }
  | {
      kind: "invalid";
      dueOn: string;
      message: string;
      fields: OrderValidationErrors;
      general: string[];
    }
  | { kind: "service"; dueOn: string; status: number; message: string }
  | { kind: "error"; dueOn: string; message: string };

export function classifyRevisionFailure(dueOn: string, error: unknown): RevisionFailure {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return { kind: "conflict", dueOn, message: error.message };
    }
    if (error.status === 422) {
      const parsed = parseOrderFieldErrors(error.details);
      return {
        kind: "invalid",
        dueOn,
        message: error.message,
        fields: parsed.fields,
        general: parsed.general,
      };
    }
    if (error.status === 429 || error.status === 503) {
      return { kind: "service", dueOn, status: error.status, message: error.message };
    }
    return { kind: "error", dueOn, message: error.message };
  }
  return {
    kind: "error",
    dueOn,
    message: error instanceof Error ? error.message : "Revisi belum berhasil.",
  };
}

export function isOrderNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

export function uniquePlanStrategies(strategies: OrderPriority[]): OrderPriority[] {
  return [...new Set(strategies)];
}

export function plansAreStale(
  plans: Pick<OrderPlans, "order_version"> & { stale?: boolean },
  orderVersion: number
): boolean {
  return plans.stale === true || plans.order_version !== orderVersion;
}

export function canExecuteG2(
  availableKg: number,
  targetKg: number,
  b04Available: boolean
): boolean {
  return b04Available && availableKg >= targetKg;
}

export function canDownloadFinalPackage(
  status: OrderStatus,
  b04Available: boolean
): boolean {
  return b04Available && status === "PUBLISHED";
}

export function inclusiveDeadlineDays(startOn: string, dueOn: string): number | null {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(startOn) || !datePattern.test(dueOn)) return null;
  const start = Date.parse(`${startOn}T00:00:00Z`);
  const due = Date.parse(`${dueOn}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(due) || due < start) return null;
  return Math.floor((due - start) / 86_400_000) + 1;
}

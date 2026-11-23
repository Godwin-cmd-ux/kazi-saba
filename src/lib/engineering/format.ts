import type { StatusKey } from "@/components/ui/badge";

const pad = (value: number, width: number) => String(value).padStart(width, "0");
const compactDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;

export const machineNumber = (seq: number) => `KS-MCH-${pad(seq, 4)}`;
export const elutionNumber = (seq: number, date: Date) => `KS-ELU-${compactDate(date)}-${pad(seq, 3)}`;
export const productionNumber = (seq: number, date: Date) => `KS-PRD-${compactDate(date)}-${pad(seq, 3)}`;
export const safetyNumber = (seq: number, date: Date) => `KS-SAF-${compactDate(date)}-${pad(seq, 3)}`;
export const workOrderNumber = (seq: number) => `KS-MWO-${pad(seq, 4)}`;

const machineStatuses: Record<string, StatusKey> = {
  OPERATIONAL: "operational",
  UNDER_MAINTENANCE: "underMaintenance",
  OUT_OF_SERVICE: "outOfService",
  RETIRED: "retired",
};

const workflowStatuses: Record<string, StatusKey> = {
  ESTIMATED: "pending",
  VERIFIED: "verified",
  OPEN: "pending",
  IN_PROGRESS: "underReview",
  CLOSED: "approved",
  REQUESTED: "pending",
  APPROVED: "approved",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

export function machineStatusKey(status: string): StatusKey {
  return machineStatuses[status] ?? "pending";
}

export function engineeringStatusKey(status: string): StatusKey {
  return workflowStatuses[status] ?? "pending";
}

export function formatGrams(value: number | string | { toString(): string }, locale = "en-GB"): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(Number(value.toString()))} g`;
}

export function formatQuantity(
  value: number | string | { toString(): string },
  digits = 2,
  locale = "en-GB",
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(Number(value.toString()));
}

export function monthStartUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

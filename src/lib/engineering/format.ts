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

export function parseElutionDateTime(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day, hour - 3, minute));
  const local = new Date(parsed.getTime() + 3 * 3_600_000);
  if (
    local.getUTCFullYear() !== year ||
    local.getUTCMonth() + 1 !== month ||
    local.getUTCDate() !== day ||
    local.getUTCHours() !== hour ||
    local.getUTCMinutes() !== minute
  ) return null;
  return parsed;
}

export function elutionHours(start: Date, end: Date): number {
  return Math.round(((end.getTime() - start.getTime()) / 3_600_000) * 100) / 100;
}

export function elutionJobDate(start: Date): Date {
  const local = new Date(start.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

export function toDateTimeInput(value: Date): string {
  return new Date(value.getTime() + 3 * 3_600_000).toISOString().slice(0, 16);
}

export function formatHours(value: number | string | { toString(): string } | null | undefined, locale = "en-GB"): string {
  if (value === null || value === undefined) return "—";
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value.toString()))} h`;
}

export function formatElutionDateTime(value: Date | string, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Dar_es_Salaam",
  }).format(new Date(value));
}

export function currentElutionMonth(now = new Date()): string {
  const local = new Date(now.getTime() + 3 * 3_600_000);
  return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1, 2)}`;
}

export function elutionMonthRange(month: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) return null;
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1)),
    end: new Date(Date.UTC(year, monthNumber, 1)),
  };
}

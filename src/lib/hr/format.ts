import type { StatusKey } from "@/components/ui/badge";

const pad = (value: number, width: number) => String(value).padStart(width, "0");

export const employeeNumber = (seq: number) => `KS-EMP-${pad(seq, 4)}`;
export const casualNumber = (seq: number) => `KS-CW-${pad(seq, 4)}`;
export const documentNumber = (seq: number) => `KS-DOC-${pad(seq, 4)}`;
const asDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));
export const contractNumber = (seq: number, start: Date | string) => {
  const date = asDate(start);
  return `KS-CTR-${date.getUTCFullYear()}-${pad(seq, 4)}`;
};
export const reportNumber = (seq: number, date: Date | string) => {
  const value = asDate(date);
  return `KS-DPR-${value.getUTCFullYear()}${pad(value.getUTCMonth() + 1, 2)}${pad(value.getUTCDate(), 2)}-${pad(seq, 3)}`;
};
export const leaveNumber = (seq: number, start: Date | string) => {
  const date = asDate(start);
  return `KS-LV-${date.getUTCFullYear()}-${pad(seq, 4)}`;
};

export function toDateInput(value: Date | null | undefined): string {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

export function parseDateInput(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function todayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export function inclusiveDays(start: Date, end: Date): number {
  return Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1);
}

export function daysUntil(date: Date): number {
  return Math.ceil((date.getTime() - todayUtc().getTime()) / 86_400_000);
}

export function isExpiringSoon(endDate: Date | null | undefined, windowDays = 60): boolean {
  if (!endDate) return false;
  const remaining = daysUntil(new Date(endDate));
  return remaining >= 0 && remaining <= windowDays;
}

export function formatDay(value: Date | string, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function formatDayTime(value: Date | string, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function formatTzs(value: number | string | { toString(): string }): string {
  return new Intl.NumberFormat("en-TZ", {
    style: "currency",
    currency: "TZS",
    maximumFractionDigits: 0,
  }).format(Number(value.toString()));
}

const statusMap: Record<string, StatusKey> = {
  ACTIVE: "active",
  INACTIVE: "inactive",
  ARCHIVED: "archived",
  DRAFT: "draft",
  SUBMITTED: "submitted",
  REVIEWED: "reviewed",
  APPROVED: "approved",
  RETURNED: "returned",
  PENDING: "pending",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
  RENEWED: "renewed",
  TERMINATED: "terminated",
};

export function hrStatusKey(status: string): StatusKey {
  return statusMap[status] ?? "pending";
}

export function contractExpiryLabel(
  endDate: Date | null,
  t: { noEnd: string; daysLeft: string },
): string {
  if (!endDate) return t.noEnd;
  const remaining = daysUntil(new Date(endDate));
  if (remaining < 0) return `${Math.abs(remaining)} ${t.daysLeft}`;
  return `${remaining} ${t.daysLeft}`;
}

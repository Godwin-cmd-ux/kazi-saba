import type { StatusKey } from "@/components/ui/badge";
import { daysUntil } from "@/lib/hr/format";

const pad = (value: number, width: number) => String(value).padStart(width, "0");
const compactDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;

export const chemicalNumber = (seq: number) => `KS-CHM-${pad(seq, 4)}`;
export const receiptNumber = (seq: number, date: Date) => `KS-CR-${compactDate(date)}-${pad(seq, 3)}`;
export const issueNumber = (seq: number, date: Date) => `KS-CI-${compactDate(date)}-${pad(seq, 3)}`;
export const saleNumber = (seq: number, date: Date) => `KS-CS-${compactDate(date)}-${pad(seq, 3)}`;
export const adjustmentNumber = (seq: number, date: Date) =>
  `KS-CA-${compactDate(date)}-${pad(seq, 3)}`;

const statuses: Record<string, StatusKey> = {
  PENDING: "pending",
  POSTED: "posted",
  APPROVED: "approved",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
};

export function chemicalStatusKey(status: string): StatusKey {
  return statuses[status] ?? "pending";
}

export function formatQty(
  value: number | string | { toString(): string },
  locale = "en-GB",
  maxDigits = 3,
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(Number(value.toString()));
}

export function quantityWithUnit(
  value: number | string | { toString(): string },
  unitLabel: string,
  locale = "en-GB",
): string {
  return `${formatQty(value, locale)} ${unitLabel}`;
}

export type ExpiryState = "NONE" | "EXPIRED" | "EXPIRING" | "OK";

export function expiryState(date: Date | null | undefined, windowDays = 30): ExpiryState {
  if (!date) return "NONE";
  const days = daysUntil(date);
  if (days < 0) return "EXPIRED";
  if (days <= windowDays) return "EXPIRING";
  return "OK";
}

export const INBOUND_MOVEMENTS = new Set(["RECEIPT", "ADJUSTMENT_POSITIVE", "REVERSAL"]);

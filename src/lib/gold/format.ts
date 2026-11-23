import type { StatusKey } from "@/components/ui/badge";

const pad = (value: number, width: number) => String(value).padStart(width, "0");
const compactDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;

export const kycNumber = (seq: number) => `KS-KYC-${pad(seq, 4)}`;
export const purchaseNumber = (seq: number, date: Date) =>
  `KS-GP-${compactDate(date)}-${pad(seq, 3)}`;
export const saleNumber = (seq: number, date: Date) => `KS-GS-${compactDate(date)}-${pad(seq, 3)}`;
export const transferNumber = (seq: number, date: Date) =>
  `KS-GT-${compactDate(date)}-${pad(seq, 3)}`;
export const lotNumber = (seq: number) => `KS-GLOT-${pad(seq, 4)}`;

const statuses: Record<string, StatusKey> = {
  PENDING: "pending",
  VERIFIED: "verified",
  SUBMITTED: "submitted",
  APPROVED: "approved",
  REJECTED: "rejected",
  RECEIVED: "received",
  IN_TRANSIT: "underReview",
  AVAILABLE: "active",
  DEPLETED: "inactive",
};

export function goldStatusKey(status: string): StatusKey {
  return statuses[status] ?? "pending";
}

export function formatGrams(
  value: number | string | { toString(): string },
  locale = "en-GB",
  maxDigits = 4,
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  }).format(Number(value.toString()));
}

export function gramsWithUnit(
  value: number | string | { toString(): string },
  locale = "en-GB",
): string {
  return `${formatGrams(value, locale)} g`;
}

export function formatPurity(
  value: number | string | { toString(): string },
  locale = "en-GB",
): string {
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value.toString()) * 100)}%`;
}

export function purityFraction(percent: number): number {
  return Math.round(percent * 1_000) / 100_000;
}

export function roundGrams(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

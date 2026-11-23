import type { StatusKey } from "@/components/ui/badge";

const pad = (value: number, width: number) => String(value).padStart(width, "0");
const compactDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;

export const customerNumber = (seq: number) => `KS-CUS-${pad(seq, 4)}`;
export const invoiceNumber = (seq: number, date: Date) => `KS-INV-${compactDate(date)}-${pad(seq, 4)}`;
export const expenseNumber = (seq: number, date: Date) => `KS-EXP-${compactDate(date)}-${pad(seq, 3)}`;
export const debtorNumber = (seq: number) => `KS-DBT-${pad(seq, 4)}`;
export const salaryAdvanceNumber = (seq: number, date: Date) =>
  `KS-ADV-${compactDate(date)}-${pad(seq, 3)}`;
export const payrollNumber = (seq: number, year: number, month: number) =>
  `KS-PAY-${year}${pad(month, 2)}-${pad(seq, 3)}`;
export const ledgerNumber = (seq: number) => `KS-LGR-${pad(seq, 5)}`;
export const salaryAdvanceRecoveryReference = (advanceRef: string, payrollRef: string) =>
  `${advanceRef}/${payrollRef}`;

const statuses: Record<string, StatusKey> = {
  DRAFT: "draft",
  SUBMITTED: "submitted",
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  POSTED: "posted",
  PAID: "paid",
  CLOSED: "cancelled",
  CANCELLED: "cancelled",
};

export function financeStatusKey(status: string): StatusKey {
  return statuses[status] ?? "pending";
}

export function monthLabel(month: number, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, Math.min(Math.max(month, 1), 12) - 1, 1)),
  );
}

export function payrollPeriodLabel(year: number, month: number, locale = "en-GB"): string {
  return `${monthLabel(month, locale)} ${year}`;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toAmount(value: { toString(): string } | number | string): number {
  return Number(value.toString());
}

export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

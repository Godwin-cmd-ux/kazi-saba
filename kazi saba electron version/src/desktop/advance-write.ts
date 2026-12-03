import type { DesktopSalaryAdvanceInput, DesktopSalaryAdvancePayInput } from "./types.js";

export class AdvanceWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "AdvanceWriteError";
    this.fieldErrors = fieldErrors;
  }
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new AdvanceWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new AdvanceWriteError(`${field} is too long`);
  return trimmed.length > 0 ? trimmed : null;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseSalaryAdvanceInput(input: unknown): DesktopSalaryAdvanceInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new AdvanceWriteError("Invalid advance payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const employeeId = typeof raw.employeeId === "string" ? raw.employeeId.trim() : "";
  if (!employeeId) fieldErrors.employeeId = ["Select the employee."];

  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || round2(amount) < 0.01 || amount > 1_000_000_000) {
    fieldErrors.amount = ["Enter a valid amount."];
  }
  const recoveryMonths = Number(raw.recoveryMonths);
  if (!Number.isInteger(recoveryMonths) || recoveryMonths < 1 || recoveryMonths > 24) {
    fieldErrors.recoveryMonths = ["Recovery months must be between 1 and 24."];
  }
  const requestDate = (typeof raw.requestDate === "string" ? raw.requestDate.trim() : "").slice(0, 10);
  if (!isDate(requestDate)) fieldErrors.requestDate = ["Select the request date."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new AdvanceWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    employeeId,
    amount: round2(amount),
    recoveryMonths,
    requestDate,
    purpose: optionalText(raw.purpose, "purpose", 500),
  };
}

export function advanceRowFromInput(
  input: DesktopSalaryAdvanceInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    employeeId: input.employeeId,
    amount: String(input.amount),
    recoveryMonths: input.recoveryMonths,
    purpose: input.purpose ?? null,
    requestDate: input.requestDate,
    status: "PENDING",
    createdById: options.createdById,
  };
}

export function advanceClearanceRow(
  advanceId: string,
  input: DesktopSalaryAdvanceInput,
  options: { employeeName: string; requestedById: string },
): Record<string, unknown> {
  return {
    id: `fc-${advanceId}`,
    sourceType: "salary_advance",
    sourceId: advanceId,
    departmentCode: "FIN",
    description: `Salary advance for ${options.employeeName}`,
    amount: String(input.amount),
    status: "PENDING",
    requestedById: options.requestedById,
  };
}

export function parseSalaryAdvancePayInput(input: unknown): DesktopSalaryAdvancePayInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new AdvanceWriteError("Invalid payment payload");
  }
  const raw = input as Record<string, unknown>;
  const advanceId = typeof raw.advanceId === "string" ? raw.advanceId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(advanceId)) throw new AdvanceWriteError("Invalid advance id");
  const paidOn = ((typeof raw.paidOn === "string" ? raw.paidOn.trim() : "") || today()).slice(0, 10);
  if (!isDate(paidOn)) {
    throw new AdvanceWriteError("Select the payment date.", { paidOn: ["Select the payment date."] });
  }
  return {
    advanceId,
    paidOn,
    paymentReference: optionalText(raw.paymentReference, "paymentReference", 80),
  };
}

/** The payment patch the server applies once Finance has cleared the advance. */
export function advancePaymentRow(
  input: DesktopSalaryAdvancePayInput,
  options: { paidById: string },
): Record<string, unknown> {
  return {
    status: "PAID",
    paidById: options.paidById,
    paidAt: input.paidOn,
    paymentReference: input.paymentReference ?? null,
  };
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * What is still owed on an advance: the amount less the payroll recoveries
 * booked against it, and nothing until the advance has actually been paid.
 */
export function advanceOutstanding(
  status: string,
  amount: number,
  recovered: number,
): number {
  if (status !== "PAID" && status !== "CLOSED") return 0;
  return round2(Math.max(0, amount - recovered));
}

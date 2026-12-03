import type { DesktopExpenseInput, DesktopExpensePayInput } from "./types.js";

export class ExpenseWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ExpenseWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const CATEGORIES = [
  "OFFICE",
  "UTILITIES",
  "TRANSPORT",
  "FUEL",
  "MAINTENANCE",
  "TRAVEL",
  "PROFESSIONAL",
  "OTHER",
] as const;
const METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ExpenseWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ExpenseWriteError(`${field} is too long`);
  return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = text(value, field, max);
  return trimmed.length > 0 ? trimmed : null;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

export function roundExpenseAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Validates an expense claim exactly as the Finance office-expense form does. */
export function parseExpenseInput(input: unknown): DesktopExpenseInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ExpenseWriteError("Invalid expense payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const expenseDate = text(raw.expenseDate, "expenseDate", 10).slice(0, 10);
  if (!isDate(expenseDate)) fieldErrors.expenseDate = ["Select the expense date."];

  const category = text(raw.category, "category", 16) || "OFFICE";
  if (!(CATEGORIES as readonly string[]).includes(category)) {
    fieldErrors.category = ["Select a valid expense category."];
  }

  const payee = text(raw.payee, "payee", 120);
  if (payee.length < 2) fieldErrors.payee = ["Enter the payee."];

  const description = text(raw.description, "description", 500);
  if (description.length < 3) fieldErrors.description = ["Describe the expense."];

  const amount = typeof raw.amount === "number" ? raw.amount : Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
    fieldErrors.amount = ["Enter a valid amount."];
  } else if (roundExpenseAmount(amount) < 0.01) {
    fieldErrors.amount = ["Enter a valid amount."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ExpenseWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    expenseDate,
    category: category as DesktopExpenseInput["category"],
    payee,
    description,
    amount: roundExpenseAmount(amount),
    supportingRef: optionalText(raw.supportingRef, "supportingRef", 80),
    departmentId: optionalText(raw.departmentId, "departmentId", 64),
  };
}

export function expenseRowFromInput(
  input: DesktopExpenseInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    expenseDate: input.expenseDate,
    category: input.category,
    payee: input.payee,
    description: input.description,
    amount: String(input.amount),
    supportingRef: input.supportingRef ?? null,
    departmentId: input.departmentId ?? null,
    status: "SUBMITTED",
    createdById: options.createdById,
  };
}

/**
 * The finance clearance that an expense raises on creation, so the offline
 * clearance queue shows the claim waiting for a Finance decision.
 */
export function expenseClearanceRow(
  sourceId: string,
  input: DesktopExpenseInput,
  options: { requestedById: string },
): Record<string, unknown> {
  return {
    sourceType: "expense",
    sourceId,
    departmentCode: "FIN",
    description: `Expense for ${input.payee}`,
    amount: String(input.amount),
    status: "PENDING",
    requestedById: options.requestedById,
  };
}

/** The payment patch the server applies once Finance has cleared the expense. */
export function expensePaymentRow(
  input: DesktopExpensePayInput,
  options: { paidById: string },
): Record<string, unknown> {
  return {
    status: "PAID",
    paidById: options.paidById,
    paidAt: `${input.paidOn}T00:00:00.000Z`,
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference ?? null,
  };
}

export function parseExpensePayInput(input: unknown): DesktopExpensePayInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ExpenseWriteError("Invalid expense payment payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new ExpenseWriteError("Invalid expense id");

  const fieldErrors: Record<string, string[]> = {};
  const rawMethod = typeof raw.paymentMethod === "string" ? raw.paymentMethod.trim() : "";
  const paymentMethod = rawMethod.slice(0, 20) || "BANK_TRANSFER";
  if (!(METHODS as readonly string[]).includes(paymentMethod)) {
    fieldErrors.paymentMethod = ["Select a valid payment method."];
  }
  const paidOn = (typeof raw.paidOn === "string" ? raw.paidOn.trim() : "").slice(0, 10);
  if (!isDate(paidOn)) fieldErrors.paidOn = ["Select the payment date."];
  if (Object.keys(fieldErrors).length > 0) {
    throw new ExpenseWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    id,
    paymentMethod: paymentMethod as DesktopExpensePayInput["paymentMethod"],
    paymentReference: optionalText(raw.paymentReference, "paymentReference", 80),
    paidOn,
  };
}

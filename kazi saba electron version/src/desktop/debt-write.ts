import type {
  DesktopDebtorAccountInput,
  DesktopDebtorAccountUpdateInput,
  DesktopDebtTransactionInput,
  DesktopDebtTransactionUpdateInput,
} from "./types.js";

export class DebtWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "DebtWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export const ACCOUNT_TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
export const TRANSACTION_TYPES = ["ADVANCE", "CHARGE", "REPAYMENT", "CREDIT"] as const;

const DEBT_EFFECT: Record<string, number> = { ADVANCE: 1, CHARGE: 1, REPAYMENT: -1, CREDIT: -1 };

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new DebtWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new DebtWriteError(`${field} is too long`);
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

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseDebtorAccountInput(input: unknown): DesktopDebtorAccountInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new DebtWriteError("Invalid account payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const type = (typeof raw.type === "string" ? raw.type.trim().toUpperCase() : "") || "OTHER";
  if (!(ACCOUNT_TYPES as readonly string[]).includes(type)) {
    fieldErrors.type = ["Select a valid account type."];
  }
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 2 || name.length > 120) fieldErrors.name = ["Enter the account name."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new DebtWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    type: type as DesktopDebtorAccountInput["type"],
    name,
    phone: optionalText(raw.phone, "phone", 40),
    email: optionalText(raw.email, "email", 120),
    notes: optionalText(raw.notes, "notes", 1_000),
  };
}

export function accountRowFromInput(
  input: DesktopDebtorAccountInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    type: input.type,
    name: input.name,
    phone: input.phone ?? null,
    email: input.email ?? null,
    notes: input.notes ?? null,
    createdById: options.createdById,
  };
}

export function parseDebtorAccountUpdateInput(input: unknown): DesktopDebtorAccountUpdateInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new DebtWriteError("Invalid account payload");
  }
  const raw = input as Record<string, unknown>;
  const accountId = text(raw.accountId, "accountId", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(accountId)) throw new DebtWriteError("Invalid account id");
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length < 2 || name.length > 120) {
    throw new DebtWriteError("Please correct the highlighted fields.", {
      name: ["Enter the account name."],
    });
  }
  return {
    accountId,
    name,
    phone: optionalText(raw.phone, "phone", 40),
    email: optionalText(raw.email, "email", 120),
    notes: optionalText(raw.notes, "notes", 1_000),
  };
}

type LedgerRow = { id?: string; type: string; amount: number; status: string };

/** Balance of one account from its own rows, using the server's effect table. */
export function accountBalance(rows: LedgerRow[]): number {
  let balance = 0;
  for (const row of rows) {
    if (row.status !== "APPROVED") continue;
    balance += (DEBT_EFFECT[row.type] ?? 0) * row.amount;
  }
  return round2(balance);
}

/**
 * What may still be repaid or credited: the posted balance less repayments and
 * credits already waiting for Finance. Editing a row excludes its own reserved
 * amount, exactly as the server does.
 */
export function repaymentCapacity(rows: LedgerRow[], excludeId?: string): number {
  const outstanding = accountBalance(rows);
  const reserved = rows
    .filter(
      (row) =>
        row.status === "PENDING" &&
        (row.type === "REPAYMENT" || row.type === "CREDIT") &&
        (!excludeId || row.id !== excludeId),
    )
    .reduce((sum, row) => sum + row.amount, 0);
  return round2(outstanding - reserved);
}

export function parseDebtTransactionInput(input: unknown): DesktopDebtTransactionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new DebtWriteError("Invalid transaction payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const accountId = typeof raw.accountId === "string" ? raw.accountId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(accountId)) throw new DebtWriteError("Invalid account id");

  const type = (typeof raw.type === "string" ? raw.type.trim().toUpperCase() : "") || "ADVANCE";
  if (!(TRANSACTION_TYPES as readonly string[]).includes(type)) {
    fieldErrors.type = ["Select a valid transaction type."];
  }
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || round2(amount) < 0.01 || amount > 1_000_000_000_000) {
    fieldErrors.amount = ["Enter a valid amount."];
  }
  const transactionDate = (typeof raw.transactionDate === "string" ? raw.transactionDate.trim() : "").slice(0, 10);
  if (!isDate(transactionDate)) fieldErrors.transactionDate = ["Select the transaction date."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new DebtWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    accountId,
    type: type as DesktopDebtTransactionInput["type"],
    amount: round2(amount),
    transactionDate,
    reference: optionalText(raw.reference, "reference", 80),
    notes: optionalText(raw.notes, "notes", 1_000),
  };
}

export function parseDebtTransactionUpdateInput(input: unknown): DesktopDebtTransactionUpdateInput {
  const parsed = parseDebtTransactionInput(input);
  const raw = input as Record<string, unknown>;
  const transactionId = typeof raw.transactionId === "string" ? raw.transactionId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(transactionId)) throw new DebtWriteError("Invalid transaction id");
  return { ...parsed, transactionId };
}

export function transactionRowFromInput(
  input: DesktopDebtTransactionInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    accountId: input.accountId,
    type: input.type,
    amount: String(input.amount),
    transactionDate: input.transactionDate,
    reference: input.reference ?? null,
    notes: input.notes ?? null,
    status: "PENDING",
    createdById: options.createdById,
  };
}

export function transactionClearanceRow(
  transactionId: string,
  input: DesktopDebtTransactionInput,
  options: { accountName: string; requestedById: string },
): Record<string, unknown> {
  return {
    id: `fc-${transactionId}`,
    sourceType: "debt_transaction",
    sourceId: transactionId,
    departmentCode: "FIN",
    description: `${input.type} for ${options.accountName}`,
    amount: String(input.amount),
    status: "PENDING",
    requestedById: options.requestedById,
  };
}

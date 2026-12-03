import { randomUUID } from "node:crypto";
import type {
  DesktopChemicalIssueDecisionInput,
  DesktopChemicalIssueInput,
  DesktopChemicalSaleInput,
} from "./types.js";
import type { BatchAvailability } from "./chemical-adjustment-write.js";

export class ChemicalIssueWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ChemicalIssueWriteError";
    this.fieldErrors = fieldErrors;
  }
}

type Row = Record<string, unknown>;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ChemicalIssueWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ChemicalIssueWriteError(`${field} is too long`);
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

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Matches the website's `roundMoney`, including its float nudge. */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Ledger id derived from the issue line, identical on the desktop and server. */
export function issueMovementId(lineId: string): string {
  return `cm-${lineId}`;
}

export function parseChemicalIssueInput(input: unknown): DesktopChemicalIssueInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalIssueWriteError("Invalid issue payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const issueDate = text(raw.issueDate, "issueDate", 10);
  if (!isDate(issueDate)) fieldErrors.issueDate = ["Select the issue date."];
  const requestedFor = text(raw.requestedFor, "requestedFor", 120);
  if (requestedFor.length < 2) fieldErrors.requestedFor = ["Enter who the issue is for."];

  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  if (linesRaw.length === 0) fieldErrors.lines = ["Add at least one issue line."];
  if (linesRaw.length > 200) fieldErrors.lines = ["This issue has too many lines."];

  const lines: { batchId: string; quantity: number }[] = [];
  const seen = new Set<string>();
  for (const entry of linesRaw) {
    if (typeof entry !== "object" || entry === null) {
      fieldErrors.lines = ["One of the issue lines is invalid."];
      break;
    }
    const line = entry as Record<string, unknown>;
    const batchId = optionalText(line.batchId, "batchId", 64) ?? "";
    const quantity = typeof line.quantity === "number" ? line.quantity : Number(line.quantity);
    if (!batchId) {
      fieldErrors.lines = ["Select a batch on every line."];
      break;
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      fieldErrors.lines = ["Enter a quantity greater than zero on every line."];
      break;
    }
    if (seen.has(batchId)) {
      fieldErrors.lines = ["The same batch appears twice on this issue."];
      break;
    }
    seen.add(batchId);
    lines.push({ batchId, quantity });
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ChemicalIssueWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    issueDate,
    requestedFor,
    purpose: optionalText(raw.purpose, "purpose", 500),
    notes: optionalText(raw.notes, "notes", 2000),
    lines,
  };
}

export function parseChemicalIssueDecisionInput(input: unknown): DesktopChemicalIssueDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalIssueWriteError("Invalid issue decision payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new ChemicalIssueWriteError("Invalid issue id");
  const decision = text(raw.decision, "decision", 16);
  if (decision !== "approve" && decision !== "reject") {
    throw new ChemicalIssueWriteError("Choose whether to approve or reject the issue.");
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > 1000) throw new ChemicalIssueWriteError("The note is too long");
  return { id, decision, note: note.length > 0 ? note : null };
}

export function issueRowsFromInput(
  input: DesktopChemicalIssueInput,
  options: { requestedById: string },
): { issue: Record<string, unknown>; lines: Record<string, unknown>[] } {
  const issueId = randomUUID();
  return {
    issue: {
      id: issueId,
      issueDate: `${input.issueDate}T00:00:00.000Z`,
      requestedFor: input.requestedFor,
      purpose: input.purpose ?? null,
      notes: input.notes ?? null,
      status: "PENDING",
      requestedById: options.requestedById,
    },
    lines: input.lines.map((line) => ({
      id: randomUUID(),
      issueId,
      batchId: line.batchId,
      quantity: String(line.quantity),
    })),
  };
}

/** Sums the requested quantity per batch, as the server's create check does. */
export function requestedPerBatch(lines: Row[]): Map<string, number> {
  const requested = new Map<string, number>();
  for (const line of lines) {
    const batchId = asString(line.batchId);
    if (!batchId) continue;
    requested.set(batchId, (requested.get(batchId) ?? 0) + asNumber(line.quantity));
  }
  return requested;
}

export function assertIssueStockAvailable(
  lines: Row[],
  availability: Map<string, BatchAvailability>,
): void {
  for (const [batchId, quantity] of requestedPerBatch(lines)) {
    const position = availability.get(batchId) ?? { onHand: 0, reserved: 0, available: 0 };
    if (quantity > position.available + 1e-9) {
      throw new ChemicalIssueWriteError("There is not enough stock for this issue.", {
        lines: ["There is not enough stock for this issue."],
      });
    }
  }
}

/**
 * Approval frees the request's own reservation, then posts one ISSUE movement
 * per line with the running balance, exactly as the website does.
 */
export function issueDecisionRows(options: {
  issue: Row;
  lines: Row[];
  availability: Map<string, BatchAvailability>;
  decision: "approve" | "reject";
  note: string | null;
  userId: string;
  decidedAt?: string;
}): { patch: Record<string, unknown>; movements: Row[] } {
  const decidedAt = options.decidedAt ?? new Date().toISOString();
  if (options.decision === "reject") {
    return {
      patch: {
        status: "REJECTED",
        decidedById: options.userId,
        decidedAt,
        decisionNote: options.note,
      },
      movements: [],
    };
  }

  const own = new Map<string, number>();
  for (const line of options.lines) {
    const batchId = asString(line.batchId);
    own.set(batchId, (own.get(batchId) ?? 0) + asNumber(line.quantity));
  }
  const posted = new Map<string, number>();
  const movements: Row[] = [];
  for (const line of options.lines) {
    const lineId = asString(line.id);
    const batchId = asString(line.batchId);
    if (!lineId) throw new ChemicalIssueWriteError("An issue line is missing its id.");
    const position = options.availability.get(batchId) ?? { onHand: 0, reserved: 0, available: 0 };
    const reservedForOthers = Math.max(0, position.reserved - (own.get(batchId) ?? 0));
    const alreadyPosted = posted.get(batchId) ?? 0;
    const quantity = asNumber(line.quantity);
    const available = position.onHand - reservedForOthers - alreadyPosted;
    if (quantity > available + 1e-9) {
      throw new ChemicalIssueWriteError("There is not enough stock for this issue.", {
        quantity: ["There is not enough stock for this issue."],
      });
    }
    const balanceAfter = position.onHand - alreadyPosted - quantity;
    posted.set(batchId, alreadyPosted + quantity);
    movements.push({
      id: issueMovementId(lineId),
      type: "ISSUE",
      chemicalId: asString(line.batchChemicalId),
      batchId,
      quantity: String(quantity),
      balanceAfter: String(balanceAfter),
      sourceType: "issue",
      sourceId: asString(options.issue.id),
      note: asString(options.issue.purpose) || `Issued to ${asString(options.issue.requestedFor)}`,
      createdById: options.userId,
    });
  }

  return {
    patch: {
      status: "APPROVED",
      decidedById: options.userId,
      decidedAt,
      decisionNote: null,
    },
    movements,
  };
}

export function parseChemicalSaleInput(input: unknown): DesktopChemicalSaleInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalIssueWriteError("Invalid sale payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const saleDate = text(raw.saleDate, "saleDate", 10);
  if (!isDate(saleDate)) fieldErrors.saleDate = ["Select the sale date."];
  const customerName = text(raw.customerName, "customerName", 120);
  if (customerName.length < 2) fieldErrors.customerName = ["Enter the customer."];
  const batchId = optionalText(raw.batchId, "batchId", 64) ?? "";
  if (!batchId) fieldErrors.batchId = ["Select a batch."];
  const quantity = typeof raw.quantity === "number" ? raw.quantity : Number(raw.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
    fieldErrors.quantity = ["Enter a quantity greater than zero."];
  }
  const unitPriceTzs = typeof raw.unitPriceTzs === "number" ? raw.unitPriceTzs : Number(raw.unitPriceTzs);
  if (!Number.isFinite(unitPriceTzs) || unitPriceTzs <= 0 || unitPriceTzs > 1_000_000_000) {
    fieldErrors.unitPriceTzs = ["Enter a unit price greater than zero."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ChemicalIssueWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    saleDate,
    customerName,
    customerContact: optionalText(raw.customerContact, "customerContact", 80),
    batchId,
    quantity,
    unitPriceTzs,
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

export function chemicalSaleFinanceId(saleId: string): string {
  return `cfs-${saleId}`;
}

export function chemicalSaleLineId(saleId: string): string {
  return `cfl-${saleId}`;
}

export function chemicalSaleClearanceId(saleId: string): string {
  return `fc-${saleId}`;
}

/**
 * The sale, its Finance sale, line and clearance rows. Ids are derived from
 * the sale so the desktop mirror and the server's transaction agree.
 */
export function saleRowsFromInput(
  input: DesktopChemicalSaleInput,
  options: { createdById: string; chemicalCode: string; chemicalName: string },
): {
  sale: Record<string, unknown>;
  financeSale: Record<string, unknown>;
  financeLine: Record<string, unknown>;
  clearance: Record<string, unknown>;
  total: number;
} {
  const saleId = randomUUID();
  const saleDate = `${input.saleDate}T00:00:00.000Z`;
  const total = round2(input.quantity * input.unitPriceTzs);
  return {
    sale: {
      id: saleId,
      saleDate,
      customerName: input.customerName,
      customerContact: input.customerContact ?? null,
      batchId: input.batchId,
      quantity: String(input.quantity),
      unitPriceTzs: String(input.unitPriceTzs),
      status: "SUBMITTED",
      notes: input.notes ?? null,
      createdById: options.createdById,
    },
    financeSale: {
      id: chemicalSaleFinanceId(saleId),
      // The server links the shared customer record; the local mirror keeps the
      // name now and receives the customer id on the next cloud pull.
      customerId: null,
      customerName: input.customerName,
      customerPhone: input.customerContact ?? null,
      saleDate,
      status: "SUBMITTED",
      taxTreatment: "UNSPECIFIED",
      taxRate: "0",
      subtotal: String(total),
      discountTotal: "0",
      taxAmount: "0",
      total: String(total),
      paidAmount: "0",
      sourceType: "chemical_sale",
      sourceId: saleId,
      notes: input.notes ?? null,
      createdById: options.createdById,
    },
    financeLine: {
      id: chemicalSaleLineId(saleId),
      saleId: chemicalSaleFinanceId(saleId),
      description: `${options.chemicalCode} · ${options.chemicalName}`,
      quantity: String(input.quantity),
      unitPrice: String(input.unitPriceTzs),
      discount: "0",
      lineTotal: String(total),
      sortOrder: 0,
    },
    clearance: {
      id: chemicalSaleClearanceId(saleId),
      sourceType: "chemical_sale",
      sourceId: saleId,
      departmentCode: "CHEM",
      description: `Chemical sale to ${input.customerName}`,
      amount: String(total),
      status: "PENDING",
      requestedById: options.createdById,
      requestedAt: new Date().toISOString(),
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
    total,
  };
}

import { randomUUID } from "node:crypto";
import type {
  DesktopChemicalAdjustmentDecisionInput,
  DesktopChemicalAdjustmentInput,
} from "./types.js";

export class ChemicalAdjustmentWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ChemicalAdjustmentWriteError";
    this.fieldErrors = fieldErrors;
  }
}

type Row = Record<string, unknown>;

export const ADJUSTMENT_TYPES = ["POSITIVE", "NEGATIVE"] as const;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ChemicalAdjustmentWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ChemicalAdjustmentWriteError(`${field} is too long`);
  return trimmed;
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

/** Ledger id derived from the adjustment, identical on the desktop and server. */
export function adjustmentMovementId(adjustmentId: string): string {
  return `cm-${adjustmentId}`;
}

export function parseChemicalAdjustmentInput(input: unknown): DesktopChemicalAdjustmentInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalAdjustmentWriteError("Invalid adjustment payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const adjustmentDate = text(raw.adjustmentDate, "adjustmentDate", 10);
  if (!isDate(adjustmentDate)) fieldErrors.adjustmentDate = ["Select the adjustment date."];

  const batchId = text(raw.batchId, "batchId", 64);
  if (!batchId) fieldErrors.batchId = ["Select a batch."];

  const type = (text(raw.type, "type", 16) || "POSITIVE").toUpperCase();
  if (!(ADJUSTMENT_TYPES as readonly string[]).includes(type)) {
    fieldErrors.type = ["Select a valid adjustment type."];
  }

  const quantity = typeof raw.quantity === "number" ? raw.quantity : Number(raw.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
    fieldErrors.quantity = ["Enter a quantity greater than zero."];
  }

  const reason = text(raw.reason, "reason", 1000);
  if (reason.length < 5) fieldErrors.reason = ["Enter a reason of at least 5 characters."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new ChemicalAdjustmentWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    adjustmentDate,
    batchId,
    type: type as DesktopChemicalAdjustmentInput["type"],
    quantity,
    reason,
  };
}

export function parseChemicalAdjustmentDecisionInput(
  input: unknown,
): DesktopChemicalAdjustmentDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalAdjustmentWriteError("Invalid adjustment decision payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new ChemicalAdjustmentWriteError("Invalid adjustment id");
  const decision = text(raw.decision, "decision", 16);
  if (decision !== "approve" && decision !== "reject") {
    throw new ChemicalAdjustmentWriteError("Choose whether to approve or reject the adjustment.");
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > 1000) throw new ChemicalAdjustmentWriteError("The note is too long");
  return { id, decision, note: note.length > 0 ? note : null };
}

export function adjustmentRowFromInput(
  input: DesktopChemicalAdjustmentInput,
  options: { requestedById: string },
): Record<string, unknown> {
  return {
    id: randomUUID(),
    adjustmentDate: input.adjustmentDate.length === 10
      ? `${input.adjustmentDate}T00:00:00.000Z`
      : input.adjustmentDate,
    batchId: input.batchId,
    type: input.type,
    quantity: String(input.quantity),
    reason: input.reason,
    status: "PENDING",
    requestedById: options.requestedById,
  };
}

export type BatchAvailability = { onHand: number; reserved: number; available: number };

/**
 * Rebuilds the server's ledger for one batch: on-hand from the movement
 * ledger, reservations from pending issue lines and submitted sales.
 */
export function batchAvailability(
  rows: { movements: Row[]; issueLines: Row[]; issues: Row[]; sales: Row[] },
  batchId: string,
): BatchAvailability {
  let onHand = 0;
  for (const movement of rows.movements) {
    if (asString(movement.batchId) !== batchId) continue;
    const type = asString(movement.type);
    const quantity = asNumber(movement.quantity);
    onHand += type === "RECEIPT" || type === "ADJUSTMENT_POSITIVE" ? quantity : -quantity;
  }

  const pendingIssues = new Set(
    rows.issues.filter((issue) => asString(issue.status) === "PENDING").map((issue) => asString(issue.id)),
  );
  let reserved = 0;
  for (const line of rows.issueLines) {
    if (asString(line.batchId) !== batchId) continue;
    if (!pendingIssues.has(asString(line.issueId))) continue;
    reserved += asNumber(line.quantity);
  }
  for (const sale of rows.sales) {
    if (asString(sale.batchId) !== batchId) continue;
    if (asString(sale.status) !== "SUBMITTED") continue;
    reserved += asNumber(sale.quantity);
  }

  return { onHand, reserved, available: Math.max(0, onHand - reserved) };
}

/**
 * Builds the decision rows. A negative adjustment may not consume stock that
 * is reserved for a pending issue or sale, exactly as the website enforces.
 */
export function adjustmentDecisionRows(options: {
  adjustment: Row;
  availability: BatchAvailability;
  decision: "approve" | "reject";
  note: string | null;
  userId: string;
  decidedAt?: string;
}): { patch: Record<string, unknown>; movement: Row | null } {
  const adjustmentId = asString(options.adjustment.id);
  if (!adjustmentId) throw new ChemicalAdjustmentWriteError("The adjustment is missing its id.");
  const decidedAt = options.decidedAt ?? new Date().toISOString();

  if (options.decision === "reject") {
    return {
      patch: {
        status: "REJECTED",
        decidedById: options.userId,
        decidedAt,
        decisionNote: options.note,
      },
      movement: null,
    };
  }

  const type = asString(options.adjustment.type);
  const quantity = asNumber(options.adjustment.quantity);
  if (quantity <= 0) throw new ChemicalAdjustmentWriteError("The adjustment quantity is invalid.");
  if (type === "NEGATIVE" && quantity > options.availability.available + 1e-9) {
    throw new ChemicalAdjustmentWriteError("There is not enough stock for this adjustment.", {
      quantity: ["There is not enough stock for this adjustment."],
    });
  }
  const balance = options.availability.onHand;
  const balanceAfter = type === "POSITIVE" ? balance + quantity : balance - quantity;
  return {
    patch: {
      status: "APPROVED",
      decidedById: options.userId,
      decidedAt,
      decisionNote: null,
    },
    movement: {
      id: adjustmentMovementId(adjustmentId),
      type: type === "POSITIVE" ? "ADJUSTMENT_POSITIVE" : "ADJUSTMENT_NEGATIVE",
      chemicalId: asString(options.adjustment.batchChemicalId),
      batchId: asString(options.adjustment.batchId),
      quantity: String(quantity),
      balanceAfter: String(balanceAfter),
      sourceType: "adjustment",
      sourceId: adjustmentId,
      note: asString(options.adjustment.reason),
      createdById: options.userId,
    },
  };
}

import { randomUUID } from "node:crypto";
import type {
  DesktopChemicalReceiptInput,
  DesktopChemicalReceiptLineInput,
  DesktopChemicalReceiptPostInput,
} from "./types.js";

export class ChemicalReceiptWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ChemicalReceiptWriteError";
    this.fieldErrors = fieldErrors;
  }
}

type Row = Record<string, unknown>;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ChemicalReceiptWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ChemicalReceiptWriteError(`${field} is too long`);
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

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return null;
}

/** Ledger ids are derived from the receipt line, identically on both sides. */
export function receiptBatchId(lineId: string): string {
  return `cb-${lineId}`;
}

export function receiptMovementId(lineId: string): string {
  return `cm-${lineId}`;
}

function normalizeDate(value: string | null): string | null {
  if (!value) return null;
  return value.length === 10 ? `${value}T00:00:00.000Z` : value;
}

/** Validates a goods receipt exactly as the receipt form does. */
export function parseChemicalReceiptInput(input: unknown): DesktopChemicalReceiptInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalReceiptWriteError("Invalid receipt payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const receivedDate = text(raw.receivedDate, "receivedDate", 10);
  if (!isDate(receivedDate)) fieldErrors.receivedDate = ["Select the receipt date."];

  const supplierName = text(raw.supplierName, "supplierName", 120);
  if (supplierName.length < 2) fieldErrors.supplierName = ["Enter the supplier's name."];

  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  if (linesRaw.length === 0) {
    fieldErrors.lines = ["Add at least one receipt line."];
  }
  if (linesRaw.length > 200) {
    fieldErrors.lines = ["This receipt has too many lines."];
  }

  const lines: DesktopChemicalReceiptLineInput[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of linesRaw.entries()) {
    if (typeof entry !== "object" || entry === null) {
      fieldErrors.lines = ["One of the receipt lines is invalid."];
      break;
    }
    const line = entry as Record<string, unknown>;
    const chemicalId = optionalText(line.chemicalId, "chemicalId", 64) ?? "";
    const batchNumber = optionalText(line.batchNumber, "batchNumber", 40) ?? "";
    const locationId = optionalText(line.locationId, "locationId", 64) ?? "";
    const quantity = typeof line.quantity === "number" ? line.quantity : Number(line.quantity);
    if (!chemicalId || !locationId) {
      fieldErrors.lines = ["Select a chemical and a location on every line."];
      break;
    }
    if (!batchNumber) {
      fieldErrors.lines = ["Enter a batch number on every line."];
      break;
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      fieldErrors.lines = ["Enter a quantity greater than zero on every line."];
      break;
    }
    const expiryDate = optionalText(line.expiryDate, "expiryDate", 10);
    if (expiryDate && !isDate(expiryDate)) {
      fieldErrors.lines = ["Enter a valid expiry date on every line."];
      break;
    }
    const key = `${chemicalId}::${batchNumber.toLocaleLowerCase("en")}`;
    if (seen.has(key)) {
      fieldErrors.lines = ["The same chemical and batch appear twice on this receipt."];
      break;
    }
    seen.add(key);
    const unitCost =
      line.unitCostTzs === undefined || line.unitCostTzs === null || line.unitCostTzs === ""
        ? null
        : Number(line.unitCostTzs);
    if (unitCost !== null && (!Number.isFinite(unitCost) || unitCost < 0)) {
      fieldErrors.lines = ["Enter a valid unit cost on every line."];
      break;
    }
    lines.push({
      chemicalId,
      batchNumber,
      locationId,
      quantity,
      expiryDate,
      sdsVersion: optionalText(line.sdsVersion, "sdsVersion", 40),
      unitCostTzs: unitCost,
    });
    void index;
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ChemicalReceiptWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    receivedDate,
    supplierName,
    deliveryNoteRef: optionalText(raw.deliveryNoteRef, "deliveryNoteRef", 80),
    notes: optionalText(raw.notes, "notes", 2000),
    lines,
  };
}

export function parseChemicalReceiptPostInput(input: unknown): DesktopChemicalReceiptPostInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ChemicalReceiptWriteError("Invalid receipt payload");
  }
  const raw = input as Record<string, unknown>;
  const receiptId = text(raw.receiptId, "receiptId", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(receiptId)) {
    throw new ChemicalReceiptWriteError("Invalid receipt id");
  }
  return { receiptId };
}

/** Local duplicate prevention mirrors the batch's unique chemical/number pair. */
export function assertNotDuplicateReceiptBatches(
  existing: Row[],
  lines: DesktopChemicalReceiptLineInput[],
): void {
  const keys = new Set(
    existing.map(
      (row) => `${asString(row.chemicalId)}::${asString(row.batchNumber).toLocaleLowerCase("en")}`,
    ),
  );
  for (const line of lines) {
    const key = `${line.chemicalId}::${line.batchNumber.toLocaleLowerCase("en")}`;
    if (keys.has(key)) {
      throw new ChemicalReceiptWriteError(
        "A batch with this number already exists for the chemical.",
        { lines: ["A batch with this number already exists for the chemical."] },
      );
    }
    keys.add(key);
  }
}

export function receiptRowsFromInput(
  input: DesktopChemicalReceiptInput,
  options: { createdById: string },
): { receipt: Record<string, unknown>; lines: Record<string, unknown>[] } {
  const receiptId = randomUUID();
  return {
    receipt: {
      id: receiptId,
      receivedDate: normalizeDate(input.receivedDate),
      supplierName: input.supplierName,
      deliveryNoteRef: input.deliveryNoteRef ?? null,
      status: "PENDING",
      notes: input.notes ?? null,
      createdById: options.createdById,
    },
    lines: input.lines.map((line) => ({
      id: randomUUID(),
      receiptId,
      chemicalId: line.chemicalId,
      batchNumber: line.batchNumber,
      locationId: line.locationId,
      quantity: String(line.quantity),
      expiryDate: normalizeDate(line.expiryDate ?? null),
      sdsVersion: line.sdsVersion ?? null,
      unitCostTzs: line.unitCostTzs === null || line.unitCostTzs === undefined
        ? null
        : String(line.unitCostTzs),
      batchId: null,
    })),
  };
}

/**
 * The ledger rows a posting creates. The ids are derived from the receipt line
 * so the desktop mirror and the server's rows agree instead of double-counting.
 */
export function receiptPostRows(options: {
  receipt: Row;
  lines: Row[];
  postedById: string;
}): {
  receiptPatch: Record<string, unknown>;
  batches: Row[];
  movements: Row[];
  linePatches: Row[];
} {
  if (options.lines.length === 0) {
    throw new ChemicalReceiptWriteError("This receipt has no lines.");
  }
  const supplierName = asString(options.receipt.supplierName);
  const receivedAt = dateString(options.receipt.receivedDate);
  if (!receivedAt) throw new ChemicalReceiptWriteError("The receipt date is invalid.");
  const postedAt = new Date().toISOString();

  const batches: Row[] = [];
  const movements: Row[] = [];
  const linePatches: Row[] = [];
  for (const line of options.lines) {
    const lineId = asString(line.id);
    if (!lineId) throw new ChemicalReceiptWriteError("A receipt line is missing its id.");
    const batchId = receiptBatchId(lineId);
    const quantity = asNumber(line.quantity);
    if (quantity <= 0) throw new ChemicalReceiptWriteError("Every line needs a quantity.");
    batches.push({
      id: batchId,
      chemicalId: asString(line.chemicalId),
      batchNumber: asString(line.batchNumber),
      locationId: asString(line.locationId),
      supplierName,
      receivedAt,
      expiryDate: dateString(line.expiryDate),
      sdsVersion: typeof line.sdsVersion === "string" ? line.sdsVersion : null,
      unitCostTzs: line.unitCostTzs === null || line.unitCostTzs === undefined
        ? null
        : String(line.unitCostTzs),
    });
    movements.push({
      id: receiptMovementId(lineId),
      type: "RECEIPT",
      chemicalId: asString(line.chemicalId),
      batchId,
      quantity: String(quantity),
      balanceAfter: String(quantity),
      sourceType: "receipt",
      sourceId: asString(options.receipt.id),
      note: `Goods receipt from ${supplierName}`,
      createdById: options.postedById,
    });
    linePatches.push({ ...line, batchId });
  }

  return {
    receiptPatch: {
      status: "POSTED",
      postedById: options.postedById,
      postedAt,
    },
    batches,
    movements,
    linePatches,
  };
}

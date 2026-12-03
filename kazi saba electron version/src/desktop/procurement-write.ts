import { randomUUID } from "node:crypto";
import type {
  DesktopAwardInput,
  DesktopGoodsReceiptInput,
  DesktopGoodsReceiptPostInput,
  DesktopQuotationInput,
  DesktopRequisitionDecisionInput,
  DesktopRequisitionInput,
  DesktopRfqInput,
  DesktopSupplierInput,
  DesktopSupplierInvoiceInput,
  DesktopSupplierInvoicePayInput,
} from "./types.js";
import { clearanceId, round2 } from "./write-shared.js";

/**
 * Offline procurement writes. These mirror the validation in
 * `/procurement/actions.ts`; the server re-applies the same rules (and the
 * permission, duplicate and maker-checker checks) when the outbox uploads.
 */
export class ProcurementWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ProcurementWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRIORITIES = ["NORMAL", "URGENT"] as const;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ProcurementWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ProcurementWriteError(`${field} is too long`);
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

function positive(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function parseSupplierInput(input: unknown): DesktopSupplierInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid supplier payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const name = text(raw.name, "name", 160);
  if (name.length < 3) fieldErrors.name = ["Enter at least 3 characters."];

  const email = optionalText(raw.email, "email", 160);
  if (email && !EMAIL.test(email)) fieldErrors.email = ["Enter a valid email address."];

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProcurementWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    name,
    contactName: optionalText(raw.contactName, "contactName", 120),
    phone: optionalText(raw.phone, "phone", 40),
    email,
    tin: optionalText(raw.tin, "tin", 40),
    address: optionalText(raw.address, "address", 300),
    category: optionalText(raw.category, "category", 80),
    notes: optionalText(raw.notes, "notes", 2000),
    isActive: raw.isActive !== false,
  };
}

export function supplierRowFromInput(
  input: DesktopSupplierInput,
  options: { createdById: string },
): Record<string, unknown> {
  return {
    id: randomUUID(),
    name: input.name,
    contactName: input.contactName ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    tin: input.tin ?? null,
    address: input.address ?? null,
    category: input.category ?? null,
    notes: input.notes ?? null,
    isActive: input.isActive,
    createdById: options.createdById,
  };
}

/** The website refuses a duplicate supplier name, case-insensitively. */
export function assertNotDuplicateSupplier(
  rows: Array<Record<string, unknown>>,
  input: { name: string; id?: string },
): void {
  const name = input.name.trim().toLowerCase();
  const duplicate = rows.some(
    (row) =>
      String(row.id ?? "") !== (input.id ?? "") &&
      String(row.name ?? "").trim().toLowerCase() === name,
  );
  if (duplicate) {
    throw new ProcurementWriteError("A record with the same name already exists.", {
      name: ["A record with the same name already exists."],
    });
  }
}

export function parseRequisitionInput(input: unknown): DesktopRequisitionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid requisition payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const requestDate = text(raw.requestDate, "requestDate", 10);
  if (!isDate(requestDate)) fieldErrors.requestDate = ["Select a valid date."];

  const neededByRaw = optionalText(raw.neededBy, "neededBy", 10);
  if (neededByRaw && !isDate(neededByRaw)) fieldErrors.neededBy = ["Select a valid date."];

  const purpose = text(raw.purpose, "purpose", 200);
  if (purpose.length < 5) fieldErrors.purpose = ["Describe the purpose in at least 5 characters."];

  const priorityRaw = optionalText(raw.priority, "priority", 16) ?? "NORMAL";
  const priority = PRIORITIES.includes(priorityRaw as (typeof PRIORITIES)[number])
    ? (priorityRaw as (typeof PRIORITIES)[number])
    : "NORMAL";

  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  if (linesRaw.length === 0) fieldErrors.lines = ["Add at least one line."];
  if (linesRaw.length > 200) fieldErrors.lines = ["This requisition has too many lines."];

  const lines: DesktopRequisitionInput["lines"] = [];
  for (const entry of linesRaw) {
    if (typeof entry !== "object" || entry === null) {
      fieldErrors.lines = ["Each line needs a description, quantity and unit price."];
      break;
    }
    const line = entry as Record<string, unknown>;
    const description = optionalText(line.description, "description", 200) ?? "";
    const quantity = positive(line.quantity);
    const unitPrice = positive(line.unitPrice);
    if (!description || !(quantity > 0) || quantity > 1_000_000_000 || !(unitPrice > 0) || unitPrice > 1_000_000_000_000) {
      fieldErrors.lines = ["Each line needs a description, quantity and unit price."];
      break;
    }
    lines.push({
      description,
      quantity,
      unit: optionalText(line.unit, "unit", 20),
      unitPrice,
    });
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProcurementWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    requestDate,
    neededBy: neededByRaw,
    departmentId: optionalText(raw.departmentId, "departmentId", 64),
    purpose,
    justification: optionalText(raw.justification, "justification", 2000),
    priority,
    notes: optionalText(raw.notes, "notes", 2000),
    lines,
  };
}

/**
 * The requisition, its lines and the recomputed estimated total. The server
 * recomputes the same totals, so a tampered payload cannot change them.
 */
export function requisitionRowsFromInput(
  input: DesktopRequisitionInput,
  options: { createdById: string },
): { requisition: Record<string, unknown>; lines: Record<string, unknown>[] } {
  const requisitionId = randomUUID();
  const estimatedTotal = round2(
    input.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
  );
  return {
    requisition: {
      id: requisitionId,
      requestDate: `${input.requestDate}T00:00:00.000Z`,
      neededBy: input.neededBy ? `${input.neededBy}T00:00:00.000Z` : null,
      departmentId: input.departmentId,
      purpose: input.purpose,
      justification: input.justification,
      priority: input.priority,
      status: "SUBMITTED",
      estimatedTotal: String(estimatedTotal),
      notes: input.notes,
      createdById: options.createdById,
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
    lines: input.lines.map((line, index) => ({
      id: randomUUID(),
      requisitionId,
      description: line.description,
      quantity: String(line.quantity),
      unit: line.unit ?? null,
      estimatedUnitPrice: String(line.unitPrice),
      lineTotal: String(round2(line.quantity * line.unitPrice)),
      sortOrder: index,
    })),
  };
}

export function parseRequisitionDecisionInput(input: unknown): DesktopRequisitionDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid requisition decision payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new ProcurementWriteError("Invalid requisition id");
  const decision = text(raw.decision, "decision", 16);
  if (decision !== "approve" && decision !== "reject") {
    throw new ProcurementWriteError("Choose whether to approve or reject the requisition.");
  }
  const note = typeof raw.note === "string" ? raw.note.trim() : "";
  if (note.length > 1000) throw new ProcurementWriteError("The note is too long");
  return { id, decision, note: note.length > 0 ? note : null };
}

/** Approval or rejection stamps the decider, the time and the optional note. */
export function requisitionDecisionPatch(options: {
  decision: "approve" | "reject";
  note: string | null;
  userId: string;
  decidedAt?: string;
}): Record<string, unknown> {
  return {
    status: options.decision === "approve" ? "APPROVED" : "REJECTED",
    decidedById: options.userId,
    decidedAt: options.decidedAt ?? new Date().toISOString(),
    decisionNote: options.note,
  };
}

function optionalDate(value: unknown, field: string): string | null {
  const raw = optionalText(value, field, 10);
  if (raw && !isDate(raw)) throw new ProcurementWriteError(`${field} must be a valid date`);
  return raw;
}

function id(value: unknown, field: string): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw)) {
    throw new ProcurementWriteError(`${field} is invalid`, { [field]: [`Select a valid ${field}.`] });
  }
  return raw;
}

/** The RFQ deadline form: an approved requisition is sourced once. */
export function parseRfqInput(input: unknown): DesktopRfqInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid RFQ payload");
  }
  const raw = input as Record<string, unknown>;
  return {
    requisitionId: id(raw.requisitionId, "requisition"),
    deadline: optionalDate(raw.deadline, "deadline"),
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

export function rfqRowFromInput(
  input: DesktopRfqInput,
  options: { createdById: string; issuedAt?: string },
): Record<string, unknown> {
  const issuedAt = options.issuedAt ?? new Date().toISOString().slice(0, 10);
  return {
    id: randomUUID(),
    requisitionId: input.requisitionId,
    issuedAt: `${issuedAt}T00:00:00.000Z`,
    deadline: input.deadline ? `${input.deadline}T00:00:00.000Z` : null,
    status: "OPEN",
    notes: input.notes,
    createdById: options.createdById,
  };
}

/** One supplier's quotation on an open RFQ, one line per requested item. */
export function parseQuotationInput(input: unknown): DesktopQuotationInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid quotation payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const rfqId = id(raw.rfqId, "rfq");
  const supplierId = id(raw.supplierId, "supplier");
  const receivedAtRaw = optionalDate(raw.receivedAt, "receivedAt");
  const receivedAt = receivedAtRaw ?? new Date().toISOString().slice(0, 10);

  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  if (linesRaw.length === 0) fieldErrors.lines = ["Add at least one line."];
  if (linesRaw.length > 200) fieldErrors.lines = ["This quotation has too many lines."];

  const lines: DesktopQuotationInput["lines"] = [];
  for (const entry of linesRaw) {
    if (typeof entry !== "object" || entry === null) {
      fieldErrors.lines = ["Each line needs a description, quantity and unit price."];
      break;
    }
    const line = entry as Record<string, unknown>;
    const description = optionalText(line.description, "description", 200) ?? "";
    const quantity = positive(line.quantity);
    const unitPrice = positive(line.unitPrice);
    if (!description || !(quantity > 0) || quantity > 1_000_000_000 || !(unitPrice > 0) || unitPrice > 1_000_000_000_000) {
      fieldErrors.lines = ["Each line needs a description, quantity and unit price."];
      break;
    }
    lines.push({ description, quantity, unitPrice });
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProcurementWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    rfqId,
    supplierId,
    receivedAt,
    notes: optionalText(raw.notes, "notes", 2000),
    lines,
  };
}

/**
 * The quotation and its priced lines. The total is recomputed here and again on
 * the server, so a tampered payload cannot change what is awarded.
 */
export function quotationRowsFromInput(input: DesktopQuotationInput): {
  quotation: Record<string, unknown>;
  lines: Record<string, unknown>[];
  total: number;
} {
  const quotationId = randomUUID();
  const total = round2(input.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  return {
    quotation: {
      id: quotationId,
      rfqId: input.rfqId,
      supplierId: input.supplierId,
      receivedAt: `${input.receivedAt}T00:00:00.000Z`,
      total: String(total),
      status: "RECEIVED",
      notes: input.notes,
    },
    lines: input.lines.map((line, index) => ({
      id: randomUUID(),
      quotationId,
      description: line.description,
      quantity: String(line.quantity),
      unitPrice: String(line.unitPrice),
      lineTotal: String(round2(line.quantity * line.unitPrice)),
      sortOrder: index,
    })),
    total,
  };
}

export function parseAwardInput(input: unknown): DesktopAwardInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid award payload");
  }
  const raw = input as Record<string, unknown>;
  return {
    rfqId: id(raw.rfqId, "rfq"),
    quotationId: id(raw.quotationId, "quotation"),
    expectedDate: optionalDate(raw.expectedDate, "expectedDate"),
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

/**
 * Awarding a quotation creates the purchase order and the Finance clearance
 * that must be granted before goods or invoices are accepted. The ids are
 * derived from the order so the desktop mirror and the server transaction agree.
 */
export function awardRowsFromInput(
  input: DesktopAwardInput,
  options: {
    createdById: string;
    requisitionId: string;
    supplierId: string;
    supplierName: string;
    lines: Array<{ description: string; quantity: number; unitPrice: number }>;
    orderDate?: string;
  },
): {
  purchaseOrder: Record<string, unknown>;
  lines: Record<string, unknown>[];
  clearance: Record<string, unknown>;
  total: number;
} {
  if (options.lines.length === 0) {
    throw new ProcurementWriteError("The quotation has no lines to order.");
  }
  const orderId = randomUUID();
  const orderDate = options.orderDate ?? new Date().toISOString().slice(0, 10);
  const total = round2(
    options.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
  );
  const orderLines = options.lines.map((line, index) => ({
    id: randomUUID(),
    poId: orderId,
    description: line.description,
    quantity: String(line.quantity),
    unitPrice: String(line.unitPrice),
    lineTotal: String(round2(line.quantity * line.unitPrice)),
    sortOrder: index,
  }));
  return {
    purchaseOrder: {
      id: orderId,
      quotationId: input.quotationId,
      rfqId: input.rfqId,
      requisitionId: options.requisitionId,
      supplierId: options.supplierId,
      orderDate: `${orderDate}T00:00:00.000Z`,
      expectedDate: input.expectedDate ? `${input.expectedDate}T00:00:00.000Z` : null,
      status: "SUBMITTED",
      subtotal: String(total),
      total: String(total),
      notes: input.notes,
      createdById: options.createdById,
      approvedById: null,
      approvedAt: null,
      rejectionNote: null,
    },
    lines: orderLines,
    clearance: {
      id: clearanceId(orderId),
      sourceType: "purchase_order",
      sourceId: orderId,
      departmentCode: "PROC",
      description: `Purchase order for ${options.supplierName}`,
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

/** A goods receipt records the quantities that actually arrived. */
export function parseGoodsReceiptInput(input: unknown): DesktopGoodsReceiptInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid goods receipt payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const poId = id(raw.poId, "purchase order");
  const receivedAtRaw = optionalDate(raw.receivedAt, "receivedAt");
  const receivedAt = receivedAtRaw ?? new Date().toISOString().slice(0, 10);

  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  if (linesRaw.length > 500) fieldErrors.lines = ["This receipt has too many lines."];
  const lines: DesktopGoodsReceiptInput["lines"] = [];
  for (const entry of linesRaw) {
    if (typeof entry !== "object" || entry === null) continue;
    const line = entry as Record<string, unknown>;
    const poLineId = optionalText(line.poLineId, "poLineId", 64) ?? "";
    const quantity = positive(line.quantity);
    if (!poLineId) continue;
    if (!Number.isFinite(quantity) || quantity < 0) {
      fieldErrors.lines = ["Enter a received quantity of zero or more."];
      break;
    }
    if (quantity === 0) continue;
    lines.push({ poLineId, quantity });
  }
  if (lines.length === 0) {
    fieldErrors.lines = ["Enter at least one received quantity."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProcurementWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    poId,
    receivedAt,
    deliveryNoteRef: optionalText(raw.deliveryNoteRef, "deliveryNoteRef", 80),
    notes: optionalText(raw.notes, "notes", 2000),
    lines,
  };
}

/** The receipt and its lines; posting is a second, separate operation. */
export function goodsReceiptRowsFromInput(
  input: DesktopGoodsReceiptInput,
  options: { createdById: string },
): { receipt: Record<string, unknown>; lines: Record<string, unknown>[] } {
  const receiptId = randomUUID();
  return {
    receipt: {
      id: receiptId,
      poId: input.poId,
      receivedAt: `${input.receivedAt}T00:00:00.000Z`,
      deliveryNoteRef: input.deliveryNoteRef,
      status: "PENDING",
      inspectionNote: null,
      notes: input.notes,
      createdById: options.createdById,
      inspectedById: null,
      inspectedAt: null,
    },
    lines: input.lines.map((line) => ({
      id: randomUUID(),
      receiptId,
      poLineId: line.poLineId,
      quantity: String(line.quantity),
    })),
  };
}

/**
 * Quantities still outstanding per purchase-order line: what was ordered minus
 * what posted receipts already accepted.
 */
export function remainingByPoLine(
  poLines: Array<Record<string, unknown>>,
  postedReceiptLines: Array<Record<string, unknown>>,
): Map<string, number> {
  const received = new Map<string, number>();
  for (const line of postedReceiptLines) {
    const poLineId = String(line.poLineId ?? "");
    if (!poLineId) continue;
    received.set(poLineId, (received.get(poLineId) ?? 0) + Number(line.quantity ?? 0));
  }
  const remaining = new Map<string, number>();
  for (const line of poLines) {
    const poLineId = String(line.id ?? "");
    if (!poLineId) continue;
    remaining.set(poLineId, round2(Number(line.quantity ?? 0) - (received.get(poLineId) ?? 0)));
  }
  return remaining;
}

export function parseGoodsReceiptPostInput(input: unknown): DesktopGoodsReceiptPostInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid receipt posting payload");
  }
  const raw = input as Record<string, unknown>;
  return {
    id: id(raw.id, "receipt"),
    inspectionNote: optionalText(raw.inspectionNote, "inspectionNote", 1000),
  };
}

/** Posting stamps the inspector and the time; it is never the creator. */
export function goodsReceiptPostPatch(options: {
  userId: string;
  inspectionNote: string | null;
  inspectedAt?: string;
}): Record<string, unknown> {
  return {
    status: "POSTED",
    inspectedById: options.userId,
    inspectedAt: options.inspectedAt ?? new Date().toISOString(),
    inspectionNote: options.inspectionNote,
  };
}

const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

export function parseSupplierInvoiceInput(input: unknown): DesktopSupplierInvoiceInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid supplier invoice payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const poId = id(raw.poId, "purchase order");
  const invoiceNumber = text(raw.invoiceNumber, "invoiceNumber", 80);
  if (!invoiceNumber) fieldErrors.invoiceNumber = ["Enter the supplier's invoice number."];
  const invoiceDateRaw = optionalDate(raw.invoiceDate, "invoiceDate");
  const invoiceDate = invoiceDateRaw ?? new Date().toISOString().slice(0, 10);
  const amount = positive(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
    fieldErrors.amount = ["Enter an amount greater than zero."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ProcurementWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    poId,
    invoiceNumber,
    invoiceDate,
    amount: round2(amount),
    notes: optionalText(raw.notes, "notes", 2000),
  };
}

/**
 * The submitted invoice and the Finance clearance that must be granted before
 * it can be paid. The clearance id is derived so the offline decision and the
 * server's clearance row agree.
 */
export function supplierInvoiceRowsFromInput(
  input: DesktopSupplierInvoiceInput,
  options: { submittedById: string; supplierId: string; supplierName: string },
): { invoice: Record<string, unknown>; clearance: Record<string, unknown> } {
  const invoiceId = randomUUID();
  return {
    invoice: {
      id: invoiceId,
      poId: input.poId,
      supplierId: options.supplierId,
      invoiceNumber: input.invoiceNumber,
      invoiceDate: `${input.invoiceDate}T00:00:00.000Z`,
      amount: String(input.amount),
      status: "SUBMITTED",
      notes: input.notes,
      submittedById: options.submittedById,
      approvedById: null,
      approvedAt: null,
      rejectionNote: null,
      paidById: null,
      paidAt: null,
      paymentMethod: null,
      paymentReference: null,
    },
    clearance: {
      id: clearanceId(invoiceId),
      sourceType: "supplier_invoice",
      sourceId: invoiceId,
      departmentCode: "PROC",
      description: `Supplier invoice ${input.invoiceNumber}`,
      amount: String(input.amount),
      status: "PENDING",
      requestedById: options.submittedById,
      requestedAt: new Date().toISOString(),
      decidedById: null,
      decidedAt: null,
      decisionNote: null,
    },
  };
}

export function parseSupplierInvoicePayInput(input: unknown): DesktopSupplierInvoicePayInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ProcurementWriteError("Invalid invoice payment payload");
  }
  const raw = input as Record<string, unknown>;
  const methodRaw = optionalText(raw.paymentMethod, "paymentMethod", 32) ?? "BANK_TRANSFER";
  const paymentMethod = PAYMENT_METHODS.includes(methodRaw as (typeof PAYMENT_METHODS)[number])
    ? (methodRaw as (typeof PAYMENT_METHODS)[number])
    : "BANK_TRANSFER";
  return {
    id: id(raw.id, "invoice"),
    paymentMethod,
    paymentReference: optionalText(raw.paymentReference, "paymentReference", 100),
  };
}

export function supplierInvoicePaymentPatch(options: {
  userId: string;
  paymentMethod: string;
  paymentReference: string | null;
  paidAt?: string;
}): Record<string, unknown> {
  return {
    status: "PAID",
    paidById: options.userId,
    paidAt: options.paidAt ?? new Date().toISOString(),
    paymentMethod: options.paymentMethod,
    paymentReference: options.paymentReference,
  };
}

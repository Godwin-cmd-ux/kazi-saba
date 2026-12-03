import type { DesktopClearanceDecisionInput } from "./types.js";
import { round2 } from "./write-shared.js";

export class ClearanceWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ClearanceWriteError";
    this.fieldErrors = fieldErrors;
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new ClearanceWriteError(`${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ClearanceWriteError(`${field} is too long`);
  return trimmed;
}

export function parseClearanceDecisionInput(input: unknown): DesktopClearanceDecisionInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new ClearanceWriteError("Invalid clearance decision payload");
  }
  const raw = input as Record<string, unknown>;
  const id = text(raw.id, "id", 64);
  if (!ID_PATTERN.test(id)) throw new ClearanceWriteError("Invalid claim id");

  const decision = typeof raw.decision === "string" ? raw.decision.trim().toUpperCase() : "";
  if (decision !== "CLEARED" && decision !== "REJECTED") {
    throw new ClearanceWriteError("Please correct the highlighted fields.", {
      decision: ["Choose to clear or reject the claim."],
    });
  }

  const rawNote = typeof raw.note === "string" ? raw.note.trim() : "";
  if (rawNote.length > 500) {
    throw new ClearanceWriteError("Please correct the highlighted fields.", {
      note: ["The decision note is too long."],
    });
  }
  if (decision === "REJECTED" && !rawNote) {
    throw new ClearanceWriteError("Please correct the highlighted fields.", {
      note: ["A rejection note is required."],
    });
  }

  return { id, decision, note: rawNote || null };
}

export type ClearanceSourceUpdate = {
  resource: string;
  expectedStatuses: string[];
  patch: Record<string, unknown>;
};

/**
 * The local status change a decision makes on the record it is about.
 *
 * Finance records, gold purchases/sales, purchase orders and supplier invoices
 * follow a decision offline. A cleared gold sale also records the movement that
 * takes the fine gold out of custody — the caller applies that separately. A
 * supplier invoice is checked against the received goods first (see
 * `supplierInvoiceMatchFailure`). Chemical claims, sale payments and finance
 * sales still stay online because deciding them releases stock or ledger
 * postings that span several documents.
 */
export function clearanceSourceUpdate(
  sourceType: string,
  decision: "CLEARED" | "REJECTED",
  options: { actorId: string; note: string | null; now: string },
): ClearanceSourceUpdate | null {
  const { actorId, note, now } = options;

  if (sourceType === "expense") {
    return {
      resource: "Expense",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "REJECTED", approvedById: actorId, approvedAt: now, decisionNote: note },
    };
  }

  if (sourceType === "salary_advance") {
    return {
      resource: "SalaryAdvance",
      expectedStatuses: ["PENDING"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", decidedById: actorId, decidedAt: now }
          : { status: "REJECTED", decidedById: actorId, decidedAt: now, decisionNote: note },
    };
  }

  if (sourceType === "debt_transaction") {
    return {
      resource: "DebtTransaction",
      expectedStatuses: ["PENDING"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", decidedById: actorId, decidedAt: now }
          : { status: "REJECTED", decidedById: actorId, decidedAt: now, decisionNote: note },
    };
  }

  if (sourceType === "payroll_run") {
    return {
      resource: "PayrollRun",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "DRAFT", decisionNote: note },
    };
  }

  if (sourceType === "gold_purchase") {
    return {
      resource: "GoldPurchase",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "REJECTED", approvedById: actorId, approvedAt: now, rejectionNote: note },
    };
  }

  if (sourceType === "gold_sale") {
    return {
      resource: "GoldSale",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "REJECTED", approvedById: actorId, approvedAt: now, rejectionNote: note },
    };
  }

  if (sourceType === "purchase_order") {
    return {
      resource: "PurchaseOrder",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "REJECTED", approvedById: actorId, approvedAt: now, rejectionNote: note },
    };
  }

  if (sourceType === "supplier_invoice") {
    return {
      resource: "SupplierInvoice",
      expectedStatuses: ["SUBMITTED"],
      patch:
        decision === "CLEARED"
          ? { status: "APPROVED", approvedById: actorId, approvedAt: now }
          : { status: "REJECTED", approvedById: actorId, approvedAt: now, rejectionNote: note },
    };
  }

  if (sourceType === "external_contract") {
    // Clearing an external contract records the decision only.
    return { resource: "ExternalContract", expectedStatuses: [], patch: {} };
  }

  return null;
}

function amount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type SupplierInvoiceMatchInput = {
  invoice: Record<string, unknown>;
  purchaseOrder: Record<string, unknown> | null;
  poLines: Array<Record<string, unknown>>;
  receipts: Array<Record<string, unknown>>;
  receiptLines: Array<Record<string, unknown>>;
  invoices: Array<Record<string, unknown>>;
};

/**
 * The server's `poMatchSnapshot` check, applied against the mirrored rows so an
 * invoice can only clear offline for goods that were actually received. The
 * server repeats the same check when the decision uploads.
 */
export function supplierInvoiceMatchFailure(input: SupplierInvoiceMatchInput): string | null {
  const { invoice, purchaseOrder, poLines, receipts, receiptLines, invoices } = input;
  if (!purchaseOrder) return "The purchase order could not be found.";
  if (purchaseOrder.status !== "APPROVED") {
    return "The purchase order has not been approved.";
  }

  const unitPrices = new Map(poLines.map((line) => [String(line.id), amount(line.unitPrice)]));
  const postedReceipts = new Set(
    receipts.filter((receipt) => receipt.status === "POSTED").map((receipt) => String(receipt.id)),
  );
  const postedLines = receiptLines.filter(
    (line) => postedReceipts.has(String(line.receiptId)) && unitPrices.has(String(line.poLineId)),
  );
  if (postedLines.length === 0) {
    return "No goods receipt has been posted for this purchase order.";
  }

  const receivedValue = round2(
    postedLines.reduce(
      (sum, line) =>
        sum + amount(line.quantity) * (unitPrices.get(String(line.poLineId)) ?? 0),
      0,
    ),
  );
  const invoicedSoFar = round2(
    invoices
      .filter((row) => row.status !== "REJECTED")
      .reduce((sum, row) => sum + amount(row.amount), 0),
  );
  const invoiceAmount = amount(invoice.amount);
  const poTotal = amount(purchaseOrder.total);

  if (invoiceAmount > receivedValue + 0.005) {
    return "The invoice is more than the value of the goods received.";
  }
  if (invoiceAmount > poTotal + 0.005) {
    return "The invoice is more than the purchase order total.";
  }
  if (invoicedSoFar > receivedValue + 0.005 || invoicedSoFar > poTotal + 0.005) {
    return "The invoices for this order exceed the value of the goods received.";
  }
  return null;
}

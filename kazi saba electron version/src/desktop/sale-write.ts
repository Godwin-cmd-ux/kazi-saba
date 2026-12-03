import { createHash, randomUUID } from "node:crypto";
import type { DesktopSaleInput, DesktopSalePaymentInput } from "./types.js";

export class SaleWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "SaleWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export const TAX_TREATMENTS = ["STANDARD", "ZERO_RATED", "EXEMPT", "UNSPECIFIED"] as const;
const METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`));
}

export type SaleLineInput = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
  sortOrder: number;
};

/**
 * Validates an invoice the way the sales form does. The tax rate comes from the
 * VAT setting the page loaded; the server recalculates it from its own setting,
 * so a stale rate only affects the local copy of the figures.
 */
export function parseSaleInput(input: unknown): DesktopSaleInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new SaleWriteError("Invalid invoice payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const saleDate = (typeof raw.saleDate === "string" ? raw.saleDate.trim() : "").slice(0, 10);
  if (!isDate(saleDate)) fieldErrors.saleDate = ["Select the invoice date."];

  const customerName = typeof raw.customerName === "string" ? raw.customerName.trim() : "";
  if (customerName.length < 2 || customerName.length > 120) {
    fieldErrors.customerName = ["Enter the customer."];
  }

  const taxTreatment = (typeof raw.taxTreatment === "string" ? raw.taxTreatment.trim() : "") || "STANDARD";
  if (!(TAX_TREATMENTS as readonly string[]).includes(taxTreatment)) {
    fieldErrors.taxTreatment = ["Select a valid tax treatment."];
  }

  const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
  const lines: SaleLineInput[] = [];
  for (const [index, entry] of rawLines.entries()) {
    if (typeof entry !== "object" || entry === null) continue;
    const line = entry as Record<string, unknown>;
    const description = typeof line.description === "string" ? line.description.trim() : "";
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    const discount = Number(line.discount ?? 0);
    const blank = !description && !line.quantity && !line.unitPrice;
    if (blank) continue;
    if (
      !description ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(unitPrice) ||
      unitPrice < 0
    ) {
      throw new SaleWriteError("One of the invoice lines is invalid.", {
        lines: ["One of the invoice lines is invalid."],
      });
    }
    const lineDiscount = Number.isFinite(discount) && discount > 0 ? discount : 0;
    if (lineDiscount > round2(quantity * unitPrice) + 0.005) {
      throw new SaleWriteError("A line discount cannot exceed the line value.", {
        lines: ["A line discount cannot exceed the line value."],
      });
    }
    lines.push({
      id: randomUUID(),
      description: description.slice(0, 200),
      quantity,
      unitPrice,
      discount: lineDiscount,
      lineTotal: round2(quantity * unitPrice - lineDiscount),
      sortOrder: index,
    });
  }
  if (lines.length === 0) {
    throw new SaleWriteError("Add at least one invoice line.", { lines: ["Add at least one invoice line."] });
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new SaleWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  const vatRate = Number(raw.vatRate);
  const rate = Number.isFinite(vatRate) && vatRate >= 0 && vatRate <= 1 ? vatRate : 0.18;

  return {
    saleDate,
    customerName,
    customerPhone:
      typeof raw.customerPhone === "string" && raw.customerPhone.trim()
        ? raw.customerPhone.trim().slice(0, 40)
        : null,
    taxTreatment: taxTreatment as DesktopSaleInput["taxTreatment"],
    notes: typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim().slice(0, 2_000) : null,
    lines,
    vatRate: rate,
  };
}

export function saleRowsFromInput(
  input: DesktopSaleInput,
  options: { createdById: string },
): {
  sale: Record<string, unknown>;
  lines: Record<string, unknown>[];
  clearance: Record<string, unknown>;
  totals: { subtotal: number; discountTotal: number; taxAmount: number; total: number };
} {
  const subtotal = round2(input.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  const discountTotal = round2(input.lines.reduce((sum, line) => sum + line.discount, 0));
  const taxRate = input.taxTreatment === "STANDARD" ? input.vatRate : 0;
  const taxAmount = round2((subtotal - discountTotal) * taxRate);
  const total = round2(subtotal - discountTotal + taxAmount);
  if (total <= 0) {
    throw new SaleWriteError("The invoice total must be positive.", {
      lines: ["The invoice total must be positive."],
    });
  }

  const saleId = randomUUID();
  return {
    sale: {
      id: saleId,
      customerName: input.customerName,
      customerPhone: input.customerPhone ?? null,
      saleDate: input.saleDate,
      status: "SUBMITTED",
      taxTreatment: input.taxTreatment,
      taxRate: String(taxRate),
      subtotal: String(subtotal),
      discountTotal: String(discountTotal),
      taxAmount: String(taxAmount),
      total: String(total),
      paidAmount: "0",
      notes: input.notes ?? null,
      createdById: options.createdById,
    },
    lines: input.lines.map((line, index) => ({
      id: line.id,
      saleId,
      description: line.description,
      quantity: String(line.quantity),
      unitPrice: String(line.unitPrice),
      discount: String(line.discount),
      lineTotal: String(line.lineTotal),
      sortOrder: index,
    })),
    clearance: {
      id: `fc-${saleId}`,
      sourceType: "finance_sale",
      sourceId: saleId,
      departmentCode: "FIN",
      description: `Sale to ${input.customerName}`,
      amount: String(total),
      status: "PENDING",
      requestedById: options.createdById,
    },
    totals: { subtotal, discountTotal, taxAmount, total },
  };
}

export function parseSalePaymentInput(input: unknown): DesktopSalePaymentInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new SaleWriteError("Invalid payment payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const saleId = typeof raw.saleId === "string" ? raw.saleId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(saleId)) throw new SaleWriteError("Invalid invoice id");

  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || round2(amount) < 0.01) {
    fieldErrors.amount = ["Enter a valid payment amount."];
  }

  const paidAt = (typeof raw.paidAt === "string" ? raw.paidAt.trim() : "").slice(0, 10);
  if (!isDate(paidAt)) fieldErrors.paidAt = ["Select the payment date."];

  const method = (typeof raw.method === "string" ? raw.method.trim() : "") || "BANK_TRANSFER";
  if (!(METHODS as readonly string[]).includes(method)) {
    fieldErrors.method = ["Select a valid payment method."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new SaleWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    saleId,
    amount: round2(amount),
    paidAt,
    method: method as DesktopSalePaymentInput["method"],
    reference:
      typeof raw.reference === "string" && raw.reference.trim()
        ? raw.reference.trim().slice(0, 80)
        : null,
    notes: null,
  };
}

/** Matches the server's key so a retried payment is recognised as the same one. */
export function salePaymentKey(input: {
  userId: string;
  saleId: string;
  amount: number;
  paidAt: string;
  method: string;
  reference: string | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "sale_payment",
        input.userId,
        input.saleId,
        input.amount,
        input.paidAt.slice(0, 10),
        input.method,
        input.reference ?? "",
      ]),
    )
    .digest("hex");
}

export function salePaymentRowsFromInput(
  input: DesktopSalePaymentInput,
  options: { userId: string; customerName: string },
): { payment: Record<string, unknown>; clearance: Record<string, unknown> } {
  const paymentId = randomUUID();
  return {
    payment: {
      id: paymentId,
      saleId: input.saleId,
      amount: String(input.amount),
      paidAt: input.paidAt,
      method: input.method,
      reference: input.reference ?? null,
      notes: input.notes ?? null,
      status: "PENDING",
      idempotencyKey: salePaymentKey({
        userId: options.userId,
        saleId: input.saleId,
        amount: input.amount,
        paidAt: input.paidAt,
        method: input.method,
        reference: input.reference ?? null,
      }),
      receivedById: options.userId,
    },
    clearance: {
      id: `fc-${paymentId}`,
      sourceType: "sale_payment",
      sourceId: paymentId,
      departmentCode: "FIN",
      description: `Invoice payment from ${options.customerName}`,
      amount: String(input.amount),
      status: "PENDING",
      requestedById: options.userId,
    },
  };
}

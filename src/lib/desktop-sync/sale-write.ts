import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney } from "@/lib/finance/format";
import { salePaymentIdempotencyKey } from "@/lib/finance/idempotency";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { withSerializable } from "@/lib/finance/ledger";
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const TAX_TREATMENTS = ["STANDARD", "ZERO_RATED", "EXEMPT", "UNSPECIFIED"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

class SaleWorkflowError extends Error {}

function rejected(
  operation: DesktopOperation,
  code: string,
  error: string,
): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(value: unknown, max: number): string | null {
  const trimmed = text(value);
  return trimmed.length > 0 ? trimmed.slice(0, max) : null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function idPattern(value: string): boolean {
  return /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

async function readable(
  user: SessionUser,
  resource: "FinanceSale" | "FinanceSaleLine" | "SalePayment",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const row =
    resource === "FinanceSale"
      ? await prisma.financeSale.findUnique({ where: { id }, select: readableSelectFor(user, definition) })
      : resource === "FinanceSaleLine"
        ? await prisma.financeSaleLine.findUnique({ where: { id }, select: readableSelectFor(user, definition) })
        : await prisma.salePayment.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow(resource, row as Record<string, unknown>) : null;
}

type SaleLine = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  sortOrder: number;
};

function parseLines(value: unknown): SaleLine[] | string {
  if (!Array.isArray(value) || value.length === 0) return "Add at least one invoice line.";
  if (value.length > 200) return "This invoice has too many lines.";
  const lines: SaleLine[] = [];
  for (const [index, raw] of value.entries()) {
    if (typeof raw !== "object" || raw === null) return "One of the invoice lines is invalid.";
    const line = raw as Record<string, unknown>;
    const description = text(line.description);
    const quantity = toNumber(line.quantity);
    const unitPrice = toNumber(line.unitPrice);
    const discount = toNumber(line.discount) ?? 0;
    if (!description || quantity === null || quantity <= 0 || unitPrice === null || unitPrice < 0) {
      return "One of the invoice lines is invalid.";
    }
    if (quantity > 1_000_000 || unitPrice > 1_000_000_000_000) {
      return "One of the invoice lines is out of range.";
    }
    if (discount < 0 || discount > roundMoney(quantity * unitPrice) + 0.005) {
      return "A line discount cannot exceed the line value.";
    }
    const id = text(line.id);
    lines.push({
      id: idPattern(id) ? id : `line-${index}-${description.slice(0, 8)}`.replace(/[^A-Za-z0-9_-]/g, ""),
      description: description.slice(0, 200),
      quantity,
      unitPrice,
      discount,
      sortOrder: Number.isInteger(line.sortOrder) ? Number(line.sortOrder) : index,
    });
  }
  return lines;
}

async function findOrCreateCustomer(name: string, phone: string | null, userId: string) {
  const existing = await prisma.customer.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing;
  return prisma.customer.create({ data: { name, phone, createdById: userId } });
}

/**
 * Invoices raised on the desktop: the lines, the totals and the Finance
 * clearance are all recomputed on the server from the submitted lines, so a
 * desktop cannot dictate its own tax or totals. Approval and payments are
 * separate records, hence no update or delete is accepted here.
 */
export async function applySaleOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("FinanceSale");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Invoice writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to raise invoices.");
  }
  if (!hasPermission(user, "finance.sales.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to raise invoices.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "An invoice is fixed once raised; decisions and payments are recorded separately.",
    );
  }

  try {
    const existing = await prisma.financeSale.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "FinanceSale", existing.id) };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const saleDate = toDate(payload.saleDate);
    if (!saleDate) return rejected(operation, "VALIDATION", "Select the invoice date.");
    if (dateOnly(saleDate).getTime() > dateOnly(new Date()).getTime()) {
      return rejected(operation, "VALIDATION", "The invoice date cannot be in the future.");
    }
    const customerName = text(payload.customerName);
    if (customerName.length < 2 || customerName.length > 120) {
      return rejected(operation, "VALIDATION", "Enter the customer.");
    }
    const taxTreatment = text(payload.taxTreatment).toUpperCase() || "STANDARD";
    if (!(TAX_TREATMENTS as readonly string[]).includes(taxTreatment)) {
      return rejected(operation, "VALIDATION", "Select a valid tax treatment.");
    }
    const lines = parseLines(payload.lines);
    if (typeof lines === "string") return rejected(operation, "VALIDATION", lines);

    const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
    const discountTotal = roundMoney(lines.reduce((sum, line) => sum + line.discount, 0));
    const vatSetting = await prisma.financeSetting.findUnique({ where: { key: "VAT_RATE" } });
    const taxRate = taxTreatment === "STANDARD" ? Number(vatSetting?.value ?? 0.18) : 0;
    const taxAmount = roundMoney((subtotal - discountTotal) * taxRate);
    const total = roundMoney(subtotal - discountTotal + taxAmount);
    if (total <= 0) return rejected(operation, "VALIDATION", "The invoice total must be positive.");

    const customerPhone = optionalText(payload.customerPhone, 40);
    const customer = await findOrCreateCustomer(customerName, customerPhone, user.id);

    const sale = await withSerializable(async (tx) => {
      const created = await tx.financeSale.create({
        data: {
          id: operation.recordId,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone,
          saleDate: dateOnly(saleDate),
          taxTreatment: taxTreatment as never,
          taxRate: String(taxRate),
          subtotal: String(subtotal),
          discountTotal: String(discountTotal),
          taxAmount: String(taxAmount),
          total: String(total),
          notes: optionalText(payload.notes, 2_000),
          createdById: user.id,
          lines: {
            create: lines.map((line) => ({
              id: line.id,
              description: line.description,
              quantity: String(line.quantity),
              unitPrice: String(line.unitPrice),
              discount: String(line.discount),
              lineTotal: String(roundMoney(line.quantity * line.unitPrice - line.discount)),
              sortOrder: line.sortOrder,
            })),
          },
        },
      });
      await ensureFinanceClearance(tx, {
        id: `fc-${created.id}`,
        sourceType: "finance_sale",
        sourceId: created.id,
        departmentCode: "FIN",
        description: `Sale to ${created.customerName}`,
        amount: total,
        requestedById: user.id,
      });
      return created;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.sale.create",
      module: "finance",
      entityType: "FinanceSale",
      entityId: sale.id,
      description: `Raised invoice for ${sale.customerName} totalling ${total.toLocaleString("en-TZ")} TZS from desktop synchronization`,
      newValue: { total: String(total), lines: lines.length, taxTreatment },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "FinanceSale", sale.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] sale operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this invoice yet" };
  }
}

/** Invoice lines normally arrive inside the invoice; a standalone line is created once. */
export async function applySaleLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("FinanceSaleLine");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Invoice lines are unavailable.");
  }
  if (!hasPermission(user, "finance.sales.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to edit invoice lines.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Invoice lines cannot be changed after the invoice is raised.");
  }
  try {
    const existing = await prisma.financeSaleLine.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "FinanceSaleLine", existing.id) };
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const saleId = text(payload.saleId);
    if (!idPattern(saleId)) return rejected(operation, "INVALID_ID", "Invalid invoice id");
    const sale = await prisma.financeSale.findUnique({ where: { id: saleId } });
    if (!sale) return rejected(operation, "CONFLICT", "The invoice this line belongs to is not on the server.");
    const description = text(payload.description);
    const quantity = toNumber(payload.quantity);
    const unitPrice = toNumber(payload.unitPrice);
    const discount = toNumber(payload.discount) ?? 0;
    if (!description || quantity === null || quantity <= 0 || unitPrice === null || unitPrice < 0 || discount < 0) {
      return rejected(operation, "VALIDATION", "Enter a valid invoice line.");
    }
    const line = await prisma.financeSaleLine.create({
      data: {
        id: operation.recordId,
        saleId,
        description: description.slice(0, 200),
        quantity: String(quantity),
        unitPrice: String(unitPrice),
        discount: String(discount),
        lineTotal: String(roundMoney(quantity * unitPrice - discount)),
        sortOrder: Number.isInteger(payload.sortOrder) ? Number(payload.sortOrder) : 0,
      },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "FinanceSaleLine", line.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] sale line operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this invoice line yet" };
  }
}

/**
 * Invoice payments are submitted for Finance clearance exactly as the website
 * submits them, with the same idempotency key and the same outstanding-balance
 * rule, and they post to the ledger only when the clearance is cleared.
 */
export async function applySalePaymentOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("SalePayment");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Payment writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record invoice payments.");
  }
  if (!hasPermission(user, "finance.sales.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record invoice payments.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "A submitted payment is decided through the clearance queue.");
  }

  try {
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const saleId = text(payload.saleId);
    if (!idPattern(saleId)) return rejected(operation, "INVALID_ID", "Invalid invoice id");
    const amount = toNumber(payload.amount);
    if (amount === null || amount <= 0 || amount > 1_000_000_000_000) {
      return rejected(operation, "VALIDATION", "Enter a valid payment amount.");
    }
    const rounded = roundMoney(amount);
    if (rounded < 0.01) return rejected(operation, "VALIDATION", "Enter a valid payment amount.");
    const paidAt = toDate(payload.paidAt);
    if (!paidAt) return rejected(operation, "VALIDATION", "Select the payment date.");
    const method = text(payload.method).toUpperCase() || "BANK_TRANSFER";
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) {
      return rejected(operation, "VALIDATION", "Select a valid payment method.");
    }
    const reference = optionalText(payload.reference, 80);

    const key = salePaymentIdempotencyKey({
      userId: user.id,
      saleId,
      amount: rounded,
      paidAt: dateOnly(paidAt),
      method,
      reference,
    });

    const byId = await prisma.salePayment.findUnique({ where: { id: operation.recordId } });
    if (byId) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "SalePayment", byId.id) };
    }
    const duplicate = await prisma.salePayment.findUnique({ where: { idempotencyKey: key } });
    if (duplicate) {
      if (duplicate.status === "REJECTED") {
        return rejected(operation, "ALREADY_PROCESSED", "This payment was already rejected by Finance.");
      }
      return { id: operation.id, status: "duplicate", record: await readable(user, "SalePayment", duplicate.id) };
    }

    let paymentId = "";
    try {
      paymentId = await withSerializable(async (tx) => {
        const sale = await tx.financeSale.findUnique({ where: { id: saleId } });
        if (!sale) throw new SaleWorkflowError("The invoice could not be found.");
        if (sale.status !== "POSTED") throw new SaleWorkflowError("Only a posted invoice accepts payments.");
        const pending = await tx.salePayment.aggregate({
          where: { saleId: sale.id, status: "PENDING" },
          _sum: { amount: true },
        });
        const outstanding = roundMoney(Number(sale.total) - Number(sale.paidAmount));
        const available = roundMoney(outstanding - Number(pending._sum.amount ?? 0));
        if (rounded > available + 0.005) {
          throw new SaleWorkflowError("The payment is more than the outstanding balance.");
        }
        const created = await tx.salePayment.create({
          data: {
            id: operation.recordId,
            saleId: sale.id,
            amount: String(rounded),
            paidAt: dateOnly(paidAt),
            method: method as never,
            reference,
            notes: optionalText(payload.notes, 500),
            status: "PENDING",
            idempotencyKey: key,
            receivedById: user.id,
          },
        });
        await ensureFinanceClearance(tx, {
          id: `fc-${created.id}`,
          sourceType: "sale_payment",
          sourceId: created.id,
          departmentCode: "FIN",
          description: `Invoice payment from ${sale.customerName}`,
          amount: rounded,
          requestedById: user.id,
        });
        return created.id;
      });
    } catch (error) {
      if (error instanceof SaleWorkflowError) {
        return rejected(operation, "PAYMENT_REFUSED", error.message);
      }
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.sale.payment.request",
      module: "finance",
      entityType: "SalePayment",
      entityId: paymentId,
      description: `Submitted invoice payment of ${rounded.toLocaleString("en-TZ")} TZS for Finance clearance from desktop synchronization`,
      newValue: { saleId, amount: String(rounded), method, status: "PENDING" },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "SalePayment", paymentId) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] sale payment operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this payment yet" };
  }
}

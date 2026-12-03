import { Prisma } from "@prisma/client";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordSatisfiesPayload } from "./idempotency";
import { enumValuesOf, fieldOf, serializeRow, versionFieldOf } from "./models";
import { applyEmployeeOperation } from "./employee-write";
import { applyCasualContractOperation } from "./casual-contract-write";
import { applyExternalContractOperation } from "./external-contract-write";
import { applyLeavePerformanceOperation } from "./leave-performance-write";
import { applyMachineOperation } from "./machine-write";
import { applyMaintenanceOperation } from "./maintenance-write";
import { applyElutionOperation } from "./elution-write";
import { applyProductionOperation, applySafetyOperation } from "./production-safety-write";
import { applyExpenseOperation } from "./expense-write";
import { applyClearanceOperation } from "./clearance-write";
import { applySaleLineOperation, applySaleOperation, applySalePaymentOperation } from "./sale-write";
import { applyDebtorAccountOperation, applyDebtTransactionOperation } from "./debt-write";
import { applySalaryAdvanceOperation } from "./advance-write";
import { applyPayrollItemOperation, applyPayrollRunOperation } from "./payroll-write";
import { applyCompanyTaxOperation } from "./tax-write";
import { applySystemOperation } from "./system-write";
import { applyChemicalOperation } from "./chemical-write";
import {
  applyGoodsReceiptLineOperation,
  applyGoodsReceiptOperation,
  applyPurchaseOrderLineOperation,
  applyPurchaseOrderOperation,
  applySupplierInvoiceOperation,
  applyQuotationLineOperation,
  applyQuotationOperation,
  applyRequisitionLineOperation,
  applyRequisitionOperation,
  applyRfqOperation,
  applySupplierOperation,
} from "./procurement-write";
import {
  applyGoldPurchaseOperation,
  applyGoldSaleOperation,
  applyGoldTransferOperation,
  applyKycOperation,
} from "./gold-write";
import {
  applyChemicalAdjustmentOperation,
  applyChemicalReceiptLineOperation,
  applyChemicalReceiptOperation,
} from "./chemical-store-write";
import {
  applyChemicalIssueLineOperation,
  applyChemicalIssueOperation,
  applyChemicalSaleOperation,
} from "./chemical-demand-write";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import {
  canWrite,
  prismaDelegateName,
  readableSelectFor,
  resourceDefinition,
  writableFieldsFor,
  type DesktopSyncResource,
} from "./resources";

const recordIdSchema = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Record ids may contain letters, digits, dashes and underscores");

export const desktopOperationSchema = z
  .object({
    id: z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/),
    type: z.enum(["CREATE", "UPDATE", "DELETE"]),
    resource: z.string().min(1).max(64),
    recordId: recordIdSchema,
    payload: z.record(z.unknown()).nullable().optional(),
    baseVersion: z.string().max(64).nullable().optional(),
    createdAt: z.string().max(64).optional(),
  })
  .strict();

export const desktopOperationsRequestSchema = z
  .object({
    protocolVersion: z.number().int().positive().optional(),
    deviceId: z.string().max(128).optional(),
    operations: z.array(desktopOperationSchema).min(1).max(200),
  })
  .strict();

type ValidationResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; code: string; error: string };

function invalid(code: string, error: string): ValidationResult {
  return { ok: false, code, error };
}

/**
 * Server-side field validation for desktop writes. Unknown fields are
 * rejected outright, required fields are enforced, and enum/date/decimal
 * values are checked before Prisma sees them.
 */
export function validateWritePayload(
  definition: DesktopSyncResource,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
): ValidationResult {
  if (!definition.write) return invalid("READ_ONLY_RESOURCE", "This resource is read-only");
  if (payload === null || payload === undefined) {
    if (mode === "CREATE") return invalid("VALIDATION", "A payload is required");
    return invalid("VALIDATION", "No changes supplied");
  }
  if (typeof payload !== "object" || Array.isArray(payload)) {
    return invalid("VALIDATION", "The payload must be an object");
  }

  const allowed = new Set(writableFieldsFor(definition));
  const body = payload as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (key === "id" || allowed.has(key)) continue;
    // The desktop outbox stores whole rows, so the server-stamped bookkeeping
    // columns (`seq`, `createdAt`, `createdById`, `requestedById`, ...) travel
    // with every payload. They are the server's to stamp, so they are ignored
    // rather than treated as an error that blocks the whole operation.
    if (isServerStampedField(key)) continue;
    return invalid("UNKNOWN_FIELD", `${definition.name}.${key} is not writable`);
  }

  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "id" || value === undefined || !allowed.has(key)) continue;
    const field = fieldOf(definition.name, key);
    if (!field) return invalid("UNKNOWN_FIELD", `${definition.name}.${key} does not exist`);

    if (value === null) {
      if (field.isRequired) return invalid("VALIDATION", `${key} is required`);
      data[key] = null;
      continue;
    }

    if (field.kind === "enum") {
      const values = enumValuesOf(field.type);
      if (typeof value !== "string" || !values.includes(value)) {
        return invalid("VALIDATION", `${key} must be one of: ${values.join(", ")}`);
      }
      data[key] = value;
      continue;
    }

    switch (field.type) {
      case "String":
        if (typeof value !== "string") return invalid("VALIDATION", `${key} must be text`);
        if (value.length > 20_000) return invalid("VALIDATION", `${key} is too long`);
        data[key] = value;
        break;
      case "Int":
        if (typeof value !== "number" || !Number.isInteger(value)) {
          return invalid("VALIDATION", `${key} must be a whole number`);
        }
        data[key] = value;
        break;
      case "Float":
        if (typeof value !== "number" || !Number.isFinite(value)) {
          return invalid("VALIDATION", `${key} must be a number`);
        }
        data[key] = value;
        break;
      case "Decimal":
        if (
          (typeof value !== "string" && typeof value !== "number") ||
          !/^-?\d+(\.\d+)?$/.test(String(value))
        ) {
          return invalid("VALIDATION", `${key} must be a decimal number`);
        }
        data[key] = String(value);
        break;
      case "Boolean":
        if (typeof value !== "boolean") return invalid("VALIDATION", `${key} must be true or false`);
        data[key] = value;
        break;
      case "DateTime": {
        const parsed = new Date(String(value));
        if (Number.isNaN(parsed.getTime())) return invalid("VALIDATION", `${key} must be a valid date`);
        data[key] = parsed;
        break;
      }
      case "Json": {
        const asText = JSON.stringify(value);
        if (asText.length > 100_000) return invalid("VALIDATION", `${key} is too large`);
        data[key] = value;
        break;
      }
      default:
        return invalid("VALIDATION", `${key} has an unsupported type`);
    }
  }

  if (mode === "CREATE") {
    const missing = writableFieldsFor(definition).filter((key) => {
      const field = fieldOf(definition.name, key);
      return field && field.isRequired && !field.hasDefaultValue && !(key in data);
    });
    if (missing.length > 0) {
      return invalid("VALIDATION", `Missing required fields: ${missing.join(", ")}`);
    }
  } else if (Object.keys(data).length === 0) {
    return invalid("VALIDATION", "No changes supplied");
  }

  return { ok: true, data };
}

/**
 * Columns stamped by the server when it applies a write. A desktop payload is
 * a whole local row, so these arrive with it and must not be sent to Prisma or
 * rejected as unknown; nothing else outside `write.fields` is tolerated.
 */
function isServerStampedField(key: string): boolean {
  return key === "seq" || key === "createdAt" || key === "updatedAt" || key.endsWith("ById");
}

function rejected(code: string, error: string): DesktopOperationResult {
  return { status: "rejected", error, code } as DesktopOperationResult;
}

function mapWriteError(error: unknown): DesktopOperationResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return rejected("UNIQUE_VIOLATION", "A record with the same unique value already exists");
    }
    if (error.code === "P2003") {
      return rejected("FOREIGN_KEY_VIOLATION", "A related record is missing or still in use");
    }
    if (error.code === "P2025") {
      return rejected("NOT_FOUND", "The record no longer exists in the cloud database");
    }
  }
  console.error("[desktop-sync] operation failed", error);
  return { status: "retry", error: "The server could not apply this operation yet" } as DesktopOperationResult;
}

type Delegate = {
  findUnique(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  create(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  update(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  delete(args: Record<string, unknown>): Promise<Record<string, unknown>>;
};

function delegateFor(modelName: string): Delegate {
  const delegate = (prisma as unknown as Record<string, Delegate | undefined>)[
    prismaDelegateName(modelName)
  ];
  if (!delegate || typeof delegate.findUnique !== "function") {
    throw new Error(`Prisma delegate for ${modelName} is unavailable`);
  }
  return delegate;
}

function versionSelect(modelName: string): Record<string, true> {
  const field = versionFieldOf(modelName);
  return { id: true, ...(field ? { [field]: true } : {}) };
}

function rowVersion(modelName: string, row: Record<string, unknown>): string | null {
  const field = versionFieldOf(modelName);
  if (!field) return null;
  const value = row[field];
  return value instanceof Date ? value.toISOString() : typeof value === "string" ? value : null;
}

function result(
  operation: DesktopOperation,
  status: DesktopOperationResult["status"],
  extra: Omit<DesktopOperationResult, "id" | "status"> = {},
): DesktopOperationResult {
  return { id: operation.id, status, ...extra };
}

async function audit(
  user: SessionUser,
  definition: DesktopSyncResource,
  operation: DesktopOperation,
): Promise<void> {
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `desktop.sync.${operation.type.toLowerCase()}`,
    module: definition.write?.auditModule ?? "system",
    entityType: definition.name,
    entityId: operation.recordId,
    description: `${definition.name} ${operation.type.toLowerCase()} applied from desktop synchronization`,
    newValue: (operation.payload ?? undefined) as Prisma.InputJsonValue,
  });
}

/**
 * Applies one desktop operation with full server-side authorization,
 * version checking, validation and audit logging.
 */
export async function applyDesktopOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition(operation.resource);
  if (!definition) return { ...rejected("UNKNOWN_RESOURCE", "Unknown resource"), id: operation.id };
  // Employee records carry HR business rules (duplicates, events, archive)
  // and their own per-operation permission checks inside the handler.
  if (definition.name === "Employee") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyEmployeeOperation(user, operation, validateWritePayload);
  }
    // Machinery has its own register rules: unique code/name and status-only edits.
  if (definition.name === "Machine") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyMachineOperation(user, operation, validateWritePayload);
  }
  // Maintenance work orders carry the approval/start/complete workflow and the
  // machine status and expense side effects.
  if (definition.name === "MaintenanceWorkOrder") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyMaintenanceOperation(user, operation, validateWritePayload);
  }
  // Elution jobs derive their date/hours server-side and verify their output once.
  if (definition.name === "ElutionJob") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyElutionOperation(user, operation);
  }
  // Production reports and safety inspections are submit-once records (safety
  // can additionally be closed), with their own date and range checks.
  if (definition.name === "ProductionReport" || definition.name === "SafetyInspection") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return definition.name === "ProductionReport"
      ? applyProductionOperation(user, operation)
      : applySafetyOperation(user, operation);
  }
  // Office expenses: raised once, then paid only after Finance clears them.
  if (definition.name === "Expense") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyExpenseOperation(user, operation);
  }
  // Finance clearance queue: claims raised by the desktop and the decisions
  // taken on them (the source transition runs inside the handler).
  if (definition.name === "FinanceClearance") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyClearanceOperation(user, operation);
  }
  // Invoices, their lines and their payments carry Finance's own totals,
  // clearance and outstanding-balance rules.
  // Debtor accounts and debt transactions carry balances, repayment capacity
  // and the clearance each draft raises.
  if (definition.name === "DebtorAccount" || definition.name === "DebtTransaction") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return definition.name === "DebtorAccount"
      ? applyDebtorAccountOperation(user, operation)
      : applyDebtTransactionOperation(user, operation);
  }
  // Salary advances are requested once and paid only after Finance clears them.
  if (definition.name === "SalaryAdvance") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applySalaryAdvanceOperation(user, operation);
  }
  // Payroll runs and their lines are server-derived: the run is rebuilt from
  // salaries, tax bands, NSSF settings and advance recoveries before it is
  // stored, submitted or posted.
  if (definition.name === "PayrollRun" || definition.name === "PayrollItem") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return definition.name === "PayrollRun"
      ? applyPayrollRunOperation(user, operation)
      : applyPayrollItemOperation(user, operation);
  }
  // Goods receipts are recorded once and posted by a second person; the
  // posting creates the batches and their RECEIPT movements.
  if (definition.name === "ChemicalReceipt" || definition.name === "ChemicalReceiptLine") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return definition.name === "ChemicalReceipt"
      ? applyChemicalReceiptOperation(user, operation)
      : applyChemicalReceiptLineOperation(user, operation);
  }
  // Chemical issues reserve stock, then a second person approves or rejects
  // them; approval posts the ISSUE movements.
  if (definition.name === "ChemicalIssue" || definition.name === "ChemicalIssueLine") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return definition.name === "ChemicalIssue"
      ? applyChemicalIssueOperation(user, operation)
      : applyChemicalIssueLineOperation(user, operation);
  }
  // Chemical sales reserve stock and raise the Finance sale and its clearance.
  if (definition.name === "ChemicalSale") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyChemicalSaleOperation(user, operation);
  }
  // Stock adjustments are requested once and approved or rejected by a second
  // person, posting the ADJUSTMENT movement when approved.
  if (definition.name === "ChemicalAdjustment") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyChemicalAdjustmentOperation(user, operation);
  }
  // The chemical register follows the store's own rules: a unique code and
  // name, a fixed base unit and an existing default location.
  if (definition.name === "Chemical") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyChemicalOperation(user, operation, validateWritePayload);
  }
  // Procurement sourcing: suppliers are registered once, requisitions are
  // raised with their lines and then decided by a second officer. An approved
  // requisition is sourced through an RFQ, quotations are recorded against it,
  // and awarding one quotation creates the purchase order and its clearance.
  if (
    [
      "Supplier",
      "Requisition",
      "RequisitionLine",
      "Rfq",
      "Quotation",
      "QuotationLine",
      "PurchaseOrder",
      "PurchaseOrderLine",
      "GoodsReceipt",
      "GoodsReceiptLine",
      "SupplierInvoice",
    ].includes(definition.name)
  ) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    switch (definition.name) {
      case "Supplier":
        return applySupplierOperation(user, operation);
      case "Requisition":
        return applyRequisitionOperation(user, operation);
      case "RequisitionLine":
        return applyRequisitionLineOperation(user, operation);
      case "Rfq":
        return applyRfqOperation(user, operation);
      case "Quotation":
        return applyQuotationOperation(user, operation);
      case "QuotationLine":
        return applyQuotationLineOperation(user, operation);
      case "PurchaseOrder":
        return applyPurchaseOrderOperation(user, operation);
      case "GoodsReceipt":
        return applyGoodsReceiptOperation(user, operation);
      case "GoodsReceiptLine":
        return applyGoodsReceiptLineOperation(user, operation);
      case "SupplierInvoice":
        return applySupplierInvoiceOperation(user, operation);
      default:
        return applyPurchaseOrderLineOperation(user, operation);
    }
  }
  // Gold-dealing records: seller due diligence, purchases and their custody,
  // transfers and sales. A sale or purchase is approved through Finance.
  if (["SellerKyc", "GoldPurchase", "GoldTransfer", "GoldSale"].includes(definition.name)) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    switch (definition.name) {
      case "SellerKyc":
        return applyKycOperation(user, operation);
      case "GoldPurchase":
        return applyGoldPurchaseOperation(user, operation);
      case "GoldTransfer":
        return applyGoldTransferOperation(user, operation);
      default:
        return applyGoldSaleOperation(user, operation);
    }
  }
  // Company tax holds the external assessment and payment facts; the estimate
  // itself is produced by the tax engine on the server.
  if (definition.name === "CompanyTaxCalculation") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyCompanyTaxOperation(user, operation);
  }
  if (["FinanceSale", "FinanceSaleLine", "SalePayment"].includes(definition.name)) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    if (definition.name === "FinanceSale") return applySaleOperation(user, operation);
    if (definition.name === "FinanceSaleLine") return applySaleLineOperation(user, operation);
    return applySalePaymentOperation(user, operation);
  }
  if (["CasualWorker", "CasualAssignment", "EmploymentContract"].includes(definition.name)) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyCasualContractOperation(user, operation, validateWritePayload);
  }
  // External contracts carry reference/title duplicates, status transitions,
  // archive reasons and Finance clearance rules inside their own handler.
  if (definition.name === "ExternalContract") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyExternalContractOperation(user, operation, validateWritePayload);
  }
  // Leave requests and daily performance carry approval and maker-checker
  // rules that live inside their own handler.
  if (["LeaveRequest", "DailyPerformanceReport"].includes(definition.name)) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applyLeavePerformanceOperation(user, operation, validateWritePayload);
  }
  // System administration: account details, role assignments and role
  // profiles carry the super-admin and last-administrator rules inside their
  // own handler (passwords are never accepted here).
  if (definition.name === "User" || definition.name === "Role") {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
      return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
    }
    return applySystemOperation(user, operation);
  }
  if (!canWrite(user, definition, operation.type)) {
    return { ...rejected("FORBIDDEN", "You are not allowed to write this resource"), id: operation.id };
  }
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(operation.recordId)) {
    return { ...rejected("INVALID_ID", "Invalid record id"), id: operation.id };
  }

  const delegate = delegateFor(definition.name);
  const select = readableSelectFor(user, definition);
  const versionField = versionFieldOf(definition.name);

  try {
    if (operation.type === "CREATE") {
      const existing = await delegate.findUnique({
        where: { id: operation.recordId },
        select: readableSelectFor(user, definition),
      });
      if (existing) {
        // Idempotent create: a retried operation acknowledges the same record.
        return result(operation, "duplicate", { record: serializeRow(definition.name, existing) });
      }

      const validation = validateWritePayload(definition, operation.payload, "CREATE");
      if (!validation.ok) return { ...rejected(validation.code, validation.error), id: operation.id };

      const data: Record<string, unknown> = {
        ...validation.data,
        id: operation.recordId,
        ...(definition.write?.derive?.(user) ?? {}),
      };
      const created = await delegate.create({ data, select });
      await audit(user, definition, operation);
      return result(operation, "applied", { record: serializeRow(definition.name, created) });
    }

    const existing = await delegate.findUnique({
      where: { id: operation.recordId },
      select: versionSelect(definition.name),
    });

    if (!existing) {
      if (operation.type === "DELETE") {
        // Idempotent delete: the record is already gone.
        return result(operation, "duplicate", { record: null });
      }
      return result(operation, "conflict", {
        record: null,
        error: "The cloud record no longer exists",
        code: "MISSING_RECORD",
      });
    }

    if (operation.baseVersion && versionField) {
      const cloudVersion = rowVersion(definition.name, existing);
      if (cloudVersion && cloudVersion !== operation.baseVersion) {
        const current = await delegate.findUnique({
          where: { id: operation.recordId },
          select,
        });
        // A retry whose change already landed is a duplicate, not a conflict.
        if (
          recordSatisfiesPayload(
            current as Record<string, unknown> | null,
            operation.payload,
          )
        ) {
          return result(operation, "duplicate", {
            record: current ? serializeRow(definition.name, current) : null,
          });
        }
        return result(operation, "conflict", {
          record: current ? serializeRow(definition.name, current) : null,
          error: "The cloud record changed after this desktop edited it",
          code: "VERSION_MISMATCH",
        });
      }
    }

    if (operation.type === "DELETE") {
      await delegate.delete({ where: { id: operation.recordId }, select });
      await audit(user, definition, operation);
      return result(operation, "applied", { record: null });
    }

    const validation = validateWritePayload(definition, operation.payload, "UPDATE");
    if (!validation.ok) return { ...rejected(validation.code, validation.error), id: operation.id };

    const updated = await delegate.update({
      where: { id: operation.recordId },
      data: validation.data,
      select,
    });
    await audit(user, definition, operation);
    return result(operation, "applied", { record: serializeRow(definition.name, updated) });
  } catch (error) {
    const mapped = mapWriteError(error);
    return { ...mapped, id: operation.id };
  }
}

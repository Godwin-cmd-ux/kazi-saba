import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney, toAmount } from "@/lib/finance/format";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { postLedgerEntry, withSerializable } from "@/lib/finance/ledger";
import { poMatchSnapshot, poOutstanding } from "@/lib/procurement/match";
import { todayUtc } from "@/lib/hr/format";
import { Prisma } from "@prisma/client";
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const PRIORITIES = ["NORMAL", "URGENT"] as const;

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

type ProcurementResource =
  | "Supplier"
  | "Requisition"
  | "Rfq"
  | "Quotation"
  | "PurchaseOrder"
  | "GoodsReceipt"
  | "SupplierInvoice";

async function readable(
  user: SessionUser,
  resource: ProcurementResource,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const select = readableSelectFor(user, definition);
  const row =
    resource === "Supplier"
      ? await prisma.supplier.findUnique({ where: { id }, select })
      : resource === "Requisition"
        ? await prisma.requisition.findUnique({ where: { id }, select })
        : resource === "Rfq"
          ? await prisma.rfq.findUnique({ where: { id }, select })
          : resource === "Quotation"
            ? await prisma.quotation.findUnique({ where: { id }, select })
            : resource === "PurchaseOrder"
              ? await prisma.purchaseOrder.findUnique({ where: { id }, select })
              : resource === "GoodsReceipt"
                ? await prisma.goodsReceipt.findUnique({ where: { id }, select })
                : await prisma.supplierInvoice.findUnique({ where: { id }, select });
  return row ? serializeRow(resource, row as unknown as Record<string, unknown>) : null;
}

type ParsedLine = {
  id: string;
  description: string;
  quantity: number;
  unit: string | null;
  unitPrice: number;
};

function parseLines(
  value: unknown,
): { ok: true; lines: ParsedLine[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, error: "Add at least one line." };
  }
  if (value.length > 200) return { ok: false, error: "This requisition has too many lines." };
  const lines: ParsedLine[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) {
      return { ok: false, error: "Each line needs a description, quantity and unit price." };
    }
    const line = raw as Record<string, unknown>;
    const id = text(line.id);
    const description = text(line.description);
    const quantity = toNumber(line.quantity);
    const unit = optionalText(line.unit, 20);
    const unitPrice = toNumber(line.unitPrice ?? line.estimatedUnitPrice);
    if (!ID_PATTERN.test(id)) return { ok: false, error: "One of the requisition lines is invalid." };
    if (!description || description.length > 200) {
      return { ok: false, error: "Each line needs a description, quantity and unit price." };
    }
    if (
      quantity === null ||
      quantity <= 0 ||
      quantity > 1_000_000_000 ||
      unitPrice === null ||
      unitPrice <= 0 ||
      unitPrice > 1_000_000_000_000
    ) {
      return { ok: false, error: "Each line needs a description, quantity and unit price." };
    }
    lines.push({ id, description, quantity, unit, unitPrice });
  }
  return { ok: true, lines };
}

type ParsedReceiptLine = { id: string; poLineId: string; quantity: number };

/** Receipt lines name an order line and the quantity that arrived. */
function parseReceiptLines(
  value: unknown,
): { ok: true; lines: ParsedReceiptLine[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length === 0) {
    return { ok: false, error: "Enter at least one received quantity." };
  }
  if (value.length > 500) return { ok: false, error: "This receipt has too many lines." };
  const lines: ParsedReceiptLine[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) {
      return { ok: false, error: "One of the receipt lines is invalid." };
    }
    const line = raw as Record<string, unknown>;
    const id = text(line.id);
    const poLineId = text(line.poLineId);
    const quantity = toNumber(line.quantity);
    if (!ID_PATTERN.test(id) || !ID_PATTERN.test(poLineId)) {
      return { ok: false, error: "One of the receipt lines is invalid." };
    }
    if (quantity === null || quantity <= 0 || quantity > 1_000_000_000) {
      return { ok: false, error: "Enter a received quantity greater than zero." };
    }
    lines.push({ id, poLineId, quantity });
  }
  return { ok: true, lines };
}

/**
 * Suppliers are registered once; the website has no supplier edit or delete, so
 * a desktop UPDATE is refused instead of changing a vendor behind its back.
 */
export async function applySupplierOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Supplier");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Suppliers are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }
  if (!hasPermission(user, "procurement.suppliers.manage")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to register suppliers.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "A supplier is registered once; it is not edited or deleted from the desktop.",
    );
  }

  try {
    const existing = await prisma.supplier.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "Supplier", existing.id) };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const name = text(payload.name);
    if (name.length < 3 || name.length > 160) {
      return rejected(operation, "VALIDATION", "Enter a supplier name of at least 3 characters.");
    }
    const email = optionalText(payload.email, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return rejected(operation, "VALIDATION", "Enter a valid email address.");
    }
    const duplicate = await prisma.supplier.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) {
      return rejected(operation, "DUPLICATE_SUPPLIER", "A supplier with this name already exists.");
    }

    const supplier = await prisma.supplier.create({
      data: {
        id: operation.recordId,
        name,
        contactName: optionalText(payload.contactName, 120),
        phone: optionalText(payload.phone, 40),
        email: email ?? undefined,
        tin: optionalText(payload.tin, 40),
        address: optionalText(payload.address, 300),
        category: optionalText(payload.category, 80),
        notes: optionalText(payload.notes, 2_000),
        isActive: payload.isActive !== false,
        createdById: user.id,
      },
      select: { id: true, name: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.supplier.create",
      module: "procurement",
      entityType: "Supplier",
      entityId: supplier.id,
      description: `Registered supplier ${supplier.name} from desktop synchronization`,
      newValue: { name: supplier.name },
    });
    return { id: operation.id, status: "applied", record: await readable(user, "Supplier", supplier.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] supplier operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not register this supplier yet" };
  }
}

/**
 * Requisitions are raised once with their lines and then approved or rejected by
 * a second officer. Totals are recomputed here, never trusted from the client.
 */
export async function applyRequisitionOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Requisition");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Requisitions are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "A requisition is never deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "procurement.requisitions.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to raise requisitions.");
      }
      const existing = await prisma.requisition.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, "Requisition", existing.id),
        };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const requestDate = toDate(payload.requestDate);
      if (!requestDate) return rejected(operation, "VALIDATION", "Select a valid request date.");
      const neededBy = payload.neededBy ? toDate(payload.neededBy) : null;
      if (payload.neededBy && !neededBy) {
        return rejected(operation, "VALIDATION", "Select a valid needed-by date.");
      }
      const purpose = text(payload.purpose);
      if (purpose.length < 5 || purpose.length > 200) {
        return rejected(operation, "VALIDATION", "Describe the purpose in at least 5 characters.");
      }
      const departmentId = optionalText(payload.departmentId, 64);
      if (departmentId) {
        const department = await prisma.department.findUnique({
          where: { id: departmentId },
          select: { id: true },
        });
        if (!department) return rejected(operation, "VALIDATION", "Select a valid department.");
      }
      const priorityRaw = text(payload.priority) || "NORMAL";
      const priority = PRIORITIES.includes(priorityRaw as (typeof PRIORITIES)[number])
        ? priorityRaw
        : "NORMAL";

      const parsedLines = parseLines(payload.lines);
      if (!parsedLines.ok) return rejected(operation, "VALIDATION", parsedLines.error);
      const lines = parsedLines.lines;
      const estimatedTotal = roundMoney(
        lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
      );

      const requisition = await prisma.requisition.create({
        data: {
          id: operation.recordId,
          requestDate,
          neededBy: neededBy ?? undefined,
          departmentId: departmentId ?? undefined,
          purpose,
          justification: optionalText(payload.justification, 2_000),
          priority,
          estimatedTotal: String(estimatedTotal),
          notes: optionalText(payload.notes, 2_000),
          createdById: user.id,
          lines: {
            create: lines.map((line, index) => ({
              id: line.id,
              description: line.description,
              quantity: String(line.quantity),
              unit: line.unit ?? undefined,
              estimatedUnitPrice: String(line.unitPrice),
              lineTotal: String(roundMoney(line.quantity * line.unitPrice)),
              sortOrder: index,
            })),
          },
        },
        select: { id: true, estimatedTotal: true },
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "procurement.requisition.create",
        module: "procurement",
        entityType: "Requisition",
        entityId: requisition.id,
        description: `Raised requisition for ${purpose} from desktop synchronization`,
        newValue: { lines: lines.length, estimatedTotal: Number(requisition.estimatedTotal) },
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "Requisition", requisition.id),
      };
    }

    // UPDATE: only a decision on a submitted requisition.
    if (!hasPermission(user, "procurement.requisitions.approve")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to decide requisitions.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const decision = text(payload.status).toUpperCase();
    if (decision !== "APPROVED" && decision !== "REJECTED") {
      return rejected(
        operation,
        "VALIDATION",
        "Only approving or rejecting a submitted requisition is supported.",
      );
    }
    const requisition = await prisma.requisition.findUnique({ where: { id: operation.recordId } });
    if (!requisition) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (requisition.status === decision) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "Requisition", requisition.id),
      };
    }
    if (requisition.status !== "SUBMITTED") {
      return rejected(operation, "INVALID_TRANSITION", "This requisition has already been decided.");
    }
    if (requisition.createdById === user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "SAME_APPROVER", "You cannot decide your own requisition.");
    }
    const decisionNote = optionalText(payload.decisionNote, 1_000);

    const updated = await prisma.requisition.updateMany({
      where: { id: requisition.id, status: "SUBMITTED" },
      data: {
        status: decision as "APPROVED" | "REJECTED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote,
      },
    });
    if (updated.count === 0) {
      return rejected(operation, "INVALID_TRANSITION", "This requisition has already been decided.");
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: decision === "APPROVED" ? "procurement.requisition.approve" : "procurement.requisition.reject",
      module: "procurement",
      entityType: "Requisition",
      entityId: requisition.id,
      description: `${decision === "APPROVED" ? "Approved" : "Rejected"} requisition for ${requisition.purpose} from desktop synchronization`,
      oldValue: { status: requisition.status },
      newValue: { status: decision, decisionNote },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "Requisition", requisition.id),
    };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] requisition operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this requisition yet" };
  }
}

/**
 * Requisition lines always arrive inside their requisition, which is where the
 * totals are recomputed, so a standalone line operation is refused.
 */
export async function applyRequisitionLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  void user;
  return rejected(
    operation,
    "UNSUPPORTED_OPERATION",
    "Requisition lines are created with the requisition that owns them.",
  );
}


/**
 * An RFQ is issued once for an approved requisition. The server stamps the issue
 * date and keeps the requisition's own approval as the prerequisite, so an
 * offline request cannot source an unapproved or already-sourced requisition.
 */
export async function applyRfqOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Rfq");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "RFQs are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }
  if (!hasPermission(user, "procurement.rfq.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to issue RFQs.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "An RFQ is issued once; it is not edited or deleted from the desktop.",
    );
  }

  try {
    const existing = await prisma.rfq.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, "Rfq", existing.id) };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const requisitionId = text(payload.requisitionId);
    if (!ID_PATTERN.test(requisitionId)) {
      return rejected(operation, "VALIDATION", "Select an approved requisition.");
    }
    const requisition = await prisma.requisition.findUnique({
      where: { id: requisitionId },
      select: { id: true, status: true, purpose: true, rfq: { select: { id: true } } },
    });
    if (!requisition) return rejected(operation, "VALIDATION", "Select an approved requisition.");
    if (requisition.status !== "APPROVED") {
      return rejected(operation, "INVALID_TRANSITION", "Only an approved requisition can be sourced.");
    }
    if (requisition.rfq) {
      return rejected(operation, "DUPLICATE_RFQ", "An RFQ has already been issued for this requisition.");
    }
    const deadline = payload.deadline ? toDate(payload.deadline) : null;
    if (payload.deadline && !deadline) {
      return rejected(operation, "VALIDATION", "Select a valid deadline.");
    }

    const rfq = await prisma.rfq.create({
      data: {
        id: operation.recordId,
        requisitionId: requisition.id,
        issuedAt: todayUtc(),
        deadline: deadline ?? undefined,
        notes: optionalText(payload.notes, 2_000),
        createdById: user.id,
      },
      select: { id: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.rfq.create",
      module: "procurement",
      entityType: "Rfq",
      entityId: rfq.id,
      description: `Issued RFQ for requisition ${requisition.purpose} from desktop synchronization`,
    });
    return { id: operation.id, status: "applied", record: await readable(user, "Rfq", rfq.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] rfq operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not issue this RFQ yet" };
  }
}

/**
 * A quotation is recorded once per supplier on an open RFQ, with its priced
 * lines. Totals are recomputed here, never trusted from the client.
 */
export async function applyQuotationOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Quotation");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Quotations are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }
  if (!hasPermission(user, "procurement.quotations.submit")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record quotations.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "A quotation is recorded once; evaluate it by awarding the RFQ instead.",
    );
  }

  try {
    const existing = await prisma.quotation.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "Quotation", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const rfqId = text(payload.rfqId);
    const supplierId = text(payload.supplierId);
    if (!ID_PATTERN.test(rfqId) || !ID_PATTERN.test(supplierId)) {
      return rejected(operation, "VALIDATION", "Select a supplier for this quotation.");
    }
    const rfq = await prisma.rfq.findUnique({
      where: { id: rfqId },
      select: { id: true, status: true, quotations: { select: { supplierId: true } } },
    });
    if (!rfq) return rejected(operation, "VALIDATION", "The RFQ could not be found.");
    if (rfq.status !== "OPEN") {
      return rejected(operation, "INVALID_TRANSITION", "Only an open RFQ can be quoted or awarded.");
    }
    if (rfq.quotations.some((quotation) => quotation.supplierId === supplierId)) {
      return rejected(operation, "DUPLICATE_QUOTATION", "This supplier has already quoted on this RFQ.");
    }
    const supplier = await prisma.supplier.findUnique({
      where: { id: supplierId },
      select: { id: true, name: true, isActive: true },
    });
    if (!supplier || !supplier.isActive) {
      return rejected(operation, "VALIDATION", "Select an active supplier.");
    }

    const parsedLines = parseLines(payload.lines);
    if (!parsedLines.ok) return rejected(operation, "VALIDATION", parsedLines.error);
    const lines = parsedLines.lines;
    const receivedAt = payload.receivedAt ? toDate(payload.receivedAt) : new Date();
    if (!receivedAt) return rejected(operation, "VALIDATION", "Select a valid received date.");
    const total = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));

    const quotation = await prisma.quotation.create({
      data: {
        id: operation.recordId,
        rfqId: rfq.id,
        supplierId: supplier.id,
        receivedAt,
        total: String(total),
        notes: optionalText(payload.notes, 2_000),
        lines: {
          create: lines.map((line, index) => ({
            id: line.id,
            description: line.description,
            quantity: String(line.quantity),
            unitPrice: String(line.unitPrice),
            lineTotal: String(roundMoney(line.quantity * line.unitPrice)),
            sortOrder: index,
          })),
        },
      },
      select: { id: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.quotation.create",
      module: "procurement",
      entityType: "Quotation",
      entityId: quotation.id,
      description: `Recorded quotation from ${supplier.name} totalling ${total} from desktop synchronization`,
      newValue: { supplier: supplier.name, total },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "Quotation", quotation.id),
    };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] quotation operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not record this quotation yet" };
  }
}

/** Quotation lines arrive with their quotation, where the total is recomputed. */
export async function applyQuotationLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  void user;
  return rejected(
    operation,
    "UNSUPPORTED_OPERATION",
    "Quotation lines are created with the quotation that owns them.",
  );
}

/**
 * Awarding a quotation is the only way a purchase order is created. The award
 * marks the selected quotation, declines the rest, closes the RFQ, creates the
 * order and raises the Finance clearance in one transaction, exactly as the
 * website's award action does.
 */
export async function applyPurchaseOrderOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("PurchaseOrder");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Purchase orders are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }
  if (
    !hasPermission(user, "procurement.quotations.evaluate") ||
    !hasPermission(user, "procurement.purchase_orders.create")
  ) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to award quotations.");
  }
  if (operation.type !== "CREATE") {
    return rejected(
      operation,
      "UNSUPPORTED_UPDATE",
      "A purchase order is decided in the Finance clearance queue, not edited from the desktop.",
    );
  }

  try {
    const existing = await prisma.purchaseOrder.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "PurchaseOrder", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const rfqId = text(payload.rfqId);
    const quotationId = text(payload.quotationId);
    if (!ID_PATTERN.test(rfqId) || !ID_PATTERN.test(quotationId)) {
      return rejected(operation, "VALIDATION", "Select a quotation to award.");
    }
    const expectedDate = payload.expectedDate ? toDate(payload.expectedDate) : null;
    if (payload.expectedDate && !expectedDate) {
      return rejected(operation, "VALIDATION", "Select a valid expected date.");
    }

    const rfq = await prisma.rfq.findUnique({
      where: { id: rfqId },
      select: { id: true, status: true, requisitionId: true },
    });
    if (!rfq) return rejected(operation, "VALIDATION", "The RFQ could not be found.");
    if (rfq.status !== "OPEN") {
      return rejected(operation, "INVALID_TRANSITION", "This RFQ has already been awarded.");
    }
    const quotation = await prisma.quotation.findUnique({
      where: { id: quotationId },
      include: {
        supplier: { select: { id: true, name: true } },
        lines: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (!quotation || quotation.rfqId !== rfq.id) {
      return rejected(operation, "VALIDATION", "The quotation could not be found.");
    }
    if (quotation.status !== "RECEIVED") {
      return rejected(operation, "INVALID_TRANSITION", "This RFQ has already been awarded.");
    }
    if (quotation.lines.length === 0) {
      return rejected(operation, "VALIDATION", "The quotation has no lines to order.");
    }

    const created = await prisma.$transaction(
      async (tx) => {
        const awarded = await tx.rfq.updateMany({
          where: { id: rfq.id, status: "OPEN" },
          data: { status: "AWARDED" },
        });
        if (awarded.count === 0) throw new Error("ALREADY_AWARDED");
        const selected = await tx.quotation.updateMany({
          where: { id: quotation.id, status: "RECEIVED" },
          data: { status: "SELECTED" },
        });
        if (selected.count === 0) throw new Error("ALREADY_AWARDED");
        await tx.quotation.updateMany({
          where: { rfqId: rfq.id, id: { not: quotation.id } },
          data: { status: "DECLINED" },
        });

        const order = await tx.purchaseOrder.create({
          data: {
            id: operation.recordId,
            quotationId: quotation.id,
            rfqId: rfq.id,
            requisitionId: rfq.requisitionId,
            supplierId: quotation.supplier.id,
            orderDate: todayUtc(),
            expectedDate: expectedDate ?? undefined,
            status: "SUBMITTED",
            subtotal: quotation.total,
            total: quotation.total,
            notes: optionalText(payload.notes, 2_000),
            createdById: user.id,
            lines: {
              create: quotation.lines.map((line, index) => ({
                id: line.id,
                description: line.description,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                lineTotal: line.lineTotal,
                sortOrder: index,
              })),
            },
          },
          select: { id: true, total: true, seq: true },
        });
        await ensureFinanceClearance(tx, {
          // Derived from the order so the desktop's local clearance mirror and
          // the decision it queues later land on the same row.
          id: `fc-${order.id}`,
          sourceType: "purchase_order",
          sourceId: order.id,
          departmentCode: "PROC",
          description: `Purchase order for ${quotation.supplier.name}`,
          amount: toAmount(order.total),
          requestedById: user.id,
        });
        return order;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.purchase_order.create",
      module: "procurement",
      entityType: "PurchaseOrder",
      entityId: created.id,
      description: `Awarded RFQ to ${quotation.supplier.name} and created purchase order from desktop synchronization`,
      newValue: { supplier: quotation.supplier.name, total: toAmount(created.total) },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "PurchaseOrder", created.id),
    };
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_AWARDED") {
      return rejected(operation, "INVALID_TRANSITION", "This RFQ has already been awarded.");
    }
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] purchase order operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not award this quotation yet",
    };
  }
}

/** Order lines are copied from the awarded quotation on the server. */
export async function applyPurchaseOrderLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  void user;
  return rejected(
    operation,
    "UNSUPPORTED_OPERATION",
    "Purchase order lines are copied from the awarded quotation.",
  );
}

/**
 * Goods receipts are recorded against an approved, cleared order with the
 * quantities that actually arrived, and posted later by a second officer after
 * inspection. Posting is what lets the goods be invoiced.
 */
export async function applyGoodsReceiptOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("GoodsReceipt");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Goods receipts are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "procurement.receipts.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to record goods receipts.");
      }
      const existing = await prisma.goodsReceipt.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, "GoodsReceipt", existing.id),
        };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const poId = text(payload.poId);
      if (!ID_PATTERN.test(poId)) {
        return rejected(operation, "VALIDATION", "Select an approved purchase order.");
      }
      const order = await prisma.purchaseOrder.findUnique({
        where: { id: poId },
        select: { id: true, status: true },
      });
      if (!order) return rejected(operation, "VALIDATION", "Select an approved purchase order.");
      if (order.status !== "APPROVED") {
        return rejected(operation, "INVALID_TRANSITION", "The purchase order must be approved first.");
      }
      if (!(await requireSourceClearance(prisma, "purchase_order", order.id))) {
        return rejected(operation, "CLEARANCE_REQUIRED", "The purchase order must be approved first.");
      }
      const receivedAt = payload.receivedAt ? toDate(payload.receivedAt) : new Date();
      if (!receivedAt) return rejected(operation, "VALIDATION", "Select a valid received date.");

      const parsedLines = parseReceiptLines(payload.lines);
      if (!parsedLines.ok) return rejected(operation, "VALIDATION", parsedLines.error);
      const receiptLines = parsedLines.lines;

      const created = await prisma.$transaction(
        async (tx) => {
          const outstanding = await poOutstanding(tx, order.id);
          if (!outstanding) throw new Error("PO_NOT_FOUND");
          const remaining = new Map(outstanding.map((line) => [line.id, line.remaining]));
          for (const line of receiptLines) {
            const still = remaining.get(line.poLineId);
            if (still === undefined) throw new Error("INVALID_LINE");
            if (line.quantity > still + 1e-9) throw new Error("OVER_QUANTITY");
          }
          return tx.goodsReceipt.create({
            data: {
              id: operation.recordId,
              poId: order.id,
              receivedAt,
              deliveryNoteRef: optionalText(payload.deliveryNoteRef, 80),
              notes: optionalText(payload.notes, 2_000),
              status: "PENDING",
              createdById: user.id,
              lines: {
                create: receiptLines.map((line) => ({
                  id: line.id,
                  poLineId: line.poLineId,
                  quantity: String(line.quantity),
                })),
              },
            },
            select: { id: true },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "procurement.receipt.create",
        module: "procurement",
        entityType: "GoodsReceipt",
        entityId: created.id,
        description: "Recorded goods receipt awaiting inspection from desktop synchronization",
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "GoodsReceipt", created.id),
      };
    }

    // UPDATE: posting after inspection.
    if (!hasPermission(user, "procurement.receipts.post")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to post goods receipts.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "POSTED") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only posting a goods receipt is supported.");
    }
    const receipt = await prisma.goodsReceipt.findUnique({
      where: { id: operation.recordId },
      include: { lines: { select: { poLineId: true, quantity: true } } },
    });
    if (!receipt) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (receipt.status === "POSTED") {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "GoodsReceipt", receipt.id),
      };
    }
    if (receipt.createdById === user.id && !canBypassMakerChecker(user)) {
      return rejected(operation, "SAME_POSTER", "A different officer must post this receipt.");
    }
    if (!(await requireSourceClearance(prisma, "purchase_order", receipt.poId))) {
      return rejected(operation, "CLEARANCE_REQUIRED", "The purchase order must be approved first.");
    }

    await withSerializable(async (tx) => {
      const outstanding = await poOutstanding(tx, receipt.poId);
      if (!outstanding) throw new Error("PO_NOT_FOUND");
      const remaining = new Map(outstanding.map((line) => [line.id, line.remaining]));
      const required = new Map<string, number>();
      for (const line of receipt.lines) {
        required.set(
          line.poLineId,
          (required.get(line.poLineId) ?? 0) + (toNumber(line.quantity) ?? 0),
        );
      }
      for (const [poLineId, quantity] of required) {
        if (quantity > (remaining.get(poLineId) ?? 0) + 0.0005) throw new Error("OVER_QUANTITY");
      }
      const updated = await tx.goodsReceipt.updateMany({
        where: { id: receipt.id, status: "PENDING" },
        data: {
          status: "POSTED",
          inspectedById: user.id,
          inspectedAt: new Date(),
          inspectionNote: optionalText(payload.inspectionNote, 1_000),
        },
      });
      if (updated.count === 0) throw new Error("ALREADY_POSTED");
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.receipt.post",
      module: "procurement",
      entityType: "GoodsReceipt",
      entityId: receipt.id,
      description: "Posted goods receipt after inspection from desktop synchronization",
      oldValue: { status: receipt.status },
      newValue: { status: "POSTED" },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "GoodsReceipt", receipt.id),
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "OVER_QUANTITY") {
        return rejected(operation, "OVER_QUANTITY", "A received quantity exceeds what is outstanding.");
      }
      if (error.message === "INVALID_LINE") {
        return rejected(operation, "VALIDATION", "One of the receipt lines is invalid.");
      }
      if (error.message === "ALREADY_POSTED") {
        return rejected(operation, "INVALID_TRANSITION", "This goods receipt has already been posted.");
      }
    }
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] goods receipt operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this receipt yet" };
  }
}

/** Receipt lines arrive with their receipt, where the quantities are checked. */
export async function applyGoodsReceiptLineOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  void user;
  return rejected(
    operation,
    "UNSUPPORTED_OPERATION",
    "Receipt lines are created with the goods receipt that owns them.",
  );
}

/**
 * A supplier invoice is submitted against an approved, cleared order that has
 * posted receipts and does not exceed the value still open. Paying it needs the
 * invoice's own Finance clearance and books the outflow.
 */
export async function applySupplierInvoiceOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("SupplierInvoice");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Supplier invoices are unavailable.");
  }
  if (!hasDepartmentAccess(user, "procurement")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage procurement.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "procurement.invoices.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to record supplier invoices.");
      }
      const existing = await prisma.supplierInvoice.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, "SupplierInvoice", existing.id),
        };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const poId = text(payload.poId);
      if (!ID_PATTERN.test(poId)) return rejected(operation, "VALIDATION", "Select a purchase order.");
      const order = await prisma.purchaseOrder.findUnique({
        where: { id: poId },
        select: { id: true, status: true, supplierId: true, supplier: { select: { name: true } } },
      });
      if (!order) return rejected(operation, "VALIDATION", "Select a purchase order.");
      if (order.status !== "APPROVED") {
        return rejected(operation, "INVALID_TRANSITION", "The purchase order must be approved first.");
      }
      if (!(await requireSourceClearance(prisma, "purchase_order", order.id))) {
        return rejected(operation, "CLEARANCE_REQUIRED", "The purchase order must be approved first.");
      }
      const invoiceNumber = text(payload.invoiceNumber);
      if (!invoiceNumber || invoiceNumber.length > 80) {
        return rejected(operation, "VALIDATION", "Enter the supplier's invoice number.");
      }
      const invoiceDate = payload.invoiceDate ? toDate(payload.invoiceDate) : new Date();
      if (!invoiceDate) return rejected(operation, "VALIDATION", "Select a valid invoice date.");
      const amount = toNumber(payload.amount);
      if (amount === null || amount <= 0 || amount > 1_000_000_000_000) {
        return rejected(operation, "VALIDATION", "Enter an amount greater than zero.");
      }
      const rounded = roundMoney(amount);

      const created = await prisma.$transaction(
        async (tx) => {
          const snapshot = await poMatchSnapshot(tx, order.id);
          if (!snapshot) throw new Error("PO_NOT_FOUND");
          if (!snapshot.hasPostedReceipt) throw new Error("NO_RECEIPT");
          if (rounded > snapshot.available + 0.005) throw new Error("AMOUNT_EXCEEDS");
          const duplicate = await tx.supplierInvoice.findUnique({
            where: {
              supplierId_invoiceNumber: {
                supplierId: order.supplierId,
                invoiceNumber,
              },
            },
            select: { id: true },
          });
          if (duplicate) throw new Error("DUPLICATE_INVOICE");
          const invoice = await tx.supplierInvoice.create({
            data: {
              id: operation.recordId,
              poId: order.id,
              supplierId: order.supplierId,
              invoiceNumber,
              invoiceDate,
              amount: String(rounded),
              status: "SUBMITTED",
              notes: optionalText(payload.notes, 2_000),
              submittedById: user.id,
            },
            select: { id: true },
          });
          await ensureFinanceClearance(tx, {
            id: `fc-${invoice.id}`,
            sourceType: "supplier_invoice",
            sourceId: invoice.id,
            departmentCode: "PROC",
            description: `Supplier invoice ${invoiceNumber}`,
            amount: rounded,
            requestedById: user.id,
          });
          return invoice;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "procurement.invoice.create",
        module: "procurement",
        entityType: "SupplierInvoice",
        entityId: created.id,
        description: `Recorded supplier invoice ${invoiceNumber} for ${rounded} from desktop synchronization`,
        newValue: { amount: rounded, poId: order.id },
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "SupplierInvoice", created.id),
      };
    }

    // UPDATE: recording the payment of an approved, cleared invoice.
    if (!hasPermission(user, "procurement.invoices.pay")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to pay supplier invoices.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "PAID") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only recording an invoice payment is supported.");
    }
    const methodRaw = text(payload.paymentMethod).toUpperCase() || "BANK_TRANSFER";
    const paymentMethod = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"].includes(methodRaw)
      ? (methodRaw as "CASH" | "BANK_TRANSFER" | "MOBILE_MONEY" | "CHEQUE")
      : "BANK_TRANSFER";
    const invoice = await prisma.supplierInvoice.findUnique({
      where: { id: operation.recordId },
      include: { supplier: { select: { name: true } } },
    });
    if (!invoice) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (invoice.status === "PAID") {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "SupplierInvoice", invoice.id),
      };
    }
    if (invoice.status !== "APPROVED") {
      return rejected(operation, "NOT_APPROVED", "The invoice must be approved and cleared first.");
    }
    if (!(await requireSourceClearance(prisma, "supplier_invoice", invoice.id))) {
      return rejected(operation, "CLEARANCE_REQUIRED", "The invoice must be approved and cleared first.");
    }
    const paymentReference =
      optionalText(payload.paymentReference, 100) ?? `PAY-${invoice.id.slice(0, 8)}`;

    await withSerializable(async (tx) => {
      const updated = await tx.supplierInvoice.updateMany({
        where: { id: invoice.id, status: "APPROVED" },
        data: {
          status: "PAID",
          paidById: user.id,
          paidAt: new Date(),
          paymentMethod,
          paymentReference,
        },
      });
      if (updated.count === 0) throw new Error("ALREADY_PAID");
      await postLedgerEntry(tx, {
        entryDate: new Date(),
        direction: "OUTFLOW",
        category: "PROCUREMENT",
        amount: toAmount(invoice.amount),
        description: `Supplier payment ${invoice.invoiceNumber} · ${invoice.supplier.name}`,
        sourceType: "supplier_invoice",
        sourceId: invoice.id,
        createdById: user.id,
      });
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "procurement.invoice.pay",
      module: "procurement",
      entityType: "SupplierInvoice",
      entityId: invoice.id,
      description: `Paid supplier invoice ${invoice.invoiceNumber} via ${paymentMethod} from desktop synchronization`,
      oldValue: { status: invoice.status },
      newValue: { status: "PAID", amount: toAmount(invoice.amount) },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "SupplierInvoice", invoice.id),
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return rejected(operation, "DUPLICATE_INVOICE", "This supplier invoice number has already been recorded.");
    }
    if (error instanceof Error) {
      if (error.message === "NO_RECEIPT") {
        return rejected(operation, "NOT_RECEIVED", "Goods must be received before invoicing.");
      }
      if (error.message === "AMOUNT_EXCEEDS") {
        return rejected(operation, "AMOUNT_EXCEEDS", "The amount exceeds what can still be invoiced.");
      }
      if (error.message === "DUPLICATE_INVOICE") {
        return rejected(operation, "DUPLICATE_INVOICE", "This supplier invoice number has already been recorded.");
      }
      if (error.message === "ALREADY_PAID") {
        return rejected(operation, "INVALID_TRANSITION", "This invoice has already been paid.");
      }
    }
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return { id: operation.id, status: "rejected", ...deterministic };
    console.error("[desktop-sync] supplier invoice operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this invoice yet" };
  }
}


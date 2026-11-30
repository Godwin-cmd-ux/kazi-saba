"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { decisionReturnPath } from "@/lib/system/approvals";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess, canBypassMakerChecker } from "@/lib/hr/access";
import type { ProcActionState } from "@/lib/procurement/form-state";
import { parseDateInput, todayUtc } from "@/lib/hr/format";
import { roundMoney, toAmount } from "@/lib/finance/format";
import { postLedgerEntry, withSerializable } from "@/lib/finance/ledger";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { poMatchSnapshot, poOutstanding } from "@/lib/procurement/match";
import { supplierInvoiceNumber } from "@/lib/procurement/format";

const PRIORITIES = ["NORMAL", "URGENT"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string): string | undefined {
  const value = text(formData, key);
  return value.length > 0 ? value : undefined;
}

function numberValue(formData: FormData, key: string): number {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : Number.NaN;
}

function denied(t: Dictionary): ProcActionState {
  return { status: "error", message: t.procurement.validation.notAllowed };
}

function failure(message: string): ProcActionState {
  return { status: "error", message };
}

function toFieldErrors(error: z.ZodError): ProcActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function revalidateProcurement(path?: string) {
  for (const target of [
    "/procurement",
    "/procurement/suppliers",
    "/procurement/requisitions",
    "/procurement/rfqs",
    "/procurement/purchase-orders",
    "/procurement/receipts",
    "/procurement/invoices",
    "/system/approvals",
    "/dashboard",
    "/finance/transactions",
  ]) {
    revalidatePath(target);
  }
  if (path) revalidatePath(path);
}

const dateInput = (formData: FormData, key: string) => parseDateInput(formData.get(key));

export async function createSupplierAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.suppliers.manage")) return denied(t);

  const schema = z.object({
    name: z.string().trim().min(3, t.procurement.suppliers.validation.nameMin).max(160),
    contactName: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(40).optional(),
    email: z
      .union([z.string().trim().email(t.procurement.suppliers.validation.email), z.literal("")])
      .optional(),
    tin: z.string().trim().max(40).optional(),
    address: z.string().trim().max(300).optional(),
    category: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
    isActive: z.boolean(),
  });

  const parsed = schema.safeParse({
    name: text(formData, "name"),
    contactName: optionalText(formData, "contactName"),
    phone: optionalText(formData, "phone"),
    email: optionalText(formData, "email") ?? "",
    tin: optionalText(formData, "tin"),
    address: optionalText(formData, "address"),
    category: optionalText(formData, "category"),
    notes: optionalText(formData, "notes"),
    isActive: text(formData, "isActive") === "on",
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const duplicate = await prisma.supplier.findFirst({
    where: { name: { equals: parsed.data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicate) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { name: [t.common.duplicateEntity] },
    };
  }

  const supplier = await prisma.supplier.create({
    data: {
      name: parsed.data.name,
      contactName: parsed.data.contactName,
      phone: parsed.data.phone,
      email: parsed.data.email || undefined,
      tin: parsed.data.tin,
      address: parsed.data.address,
      category: parsed.data.category,
      notes: parsed.data.notes,
      isActive: parsed.data.isActive,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.supplier.create",
    module: "procurement",
    entityType: "Supplier",
    entityId: supplier.id,
    description: `Registered supplier ${supplier.name}`,
    newValue: { name: supplier.name, tin: supplier.tin ?? null },
    ipAddress: await auditContext(),
  });

  revalidateProcurement("/procurement/suppliers");
  redirect("/procurement/suppliers?created=1");
}

export async function createRequisitionAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.requisitions.create")) return denied(t);

  const descriptions = formData.getAll("lineDescription");
  const quantities = formData.getAll("lineQuantity");
  const units = formData.getAll("lineUnit");
  const prices = formData.getAll("lineUnitPrice");

  const lines: { description: string; quantity: number; unit: string | undefined; unitPrice: number }[] = [];
  for (let index = 0; index < descriptions.length; index += 1) {
    const descriptionValue = descriptions[index];
    const quantityValue = quantities[index];
    const unitValue = units[index];
    const priceValue = prices[index];
    const description = typeof descriptionValue === "string" ? descriptionValue.trim() : "";
    const quantityRaw = typeof quantityValue === "string" ? quantityValue.trim() : "";
    const unitRaw = typeof unitValue === "string" ? unitValue.trim() : "";
    const priceRaw = typeof priceValue === "string" ? priceValue.trim() : "";
    if (!description && !quantityRaw && !priceRaw) continue;
    const quantity = Number(quantityRaw);
    const unitPrice = Number(priceRaw);
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      return failure(t.procurement.requisitions.validation.invalidLine);
    }
    lines.push({ description, quantity, unit: unitRaw || undefined, unitPrice });
  }
  if (lines.length === 0) return failure(t.procurement.requisitions.validation.atLeastOneLine);

  const requestDate = dateInput(formData, "requestDate");
  if (!requestDate) return failure(t.procurement.requisitions.validation.dateInvalid);
  const neededBy = dateInput(formData, "neededBy");
  const purpose = text(formData, "purpose");
  if (purpose.length < 5) return failure(t.procurement.requisitions.validation.purposeMin);
  const priorityRaw = text(formData, "priority") || "NORMAL";
  const priority = PRIORITIES.includes(priorityRaw as (typeof PRIORITIES)[number]) ? priorityRaw : "NORMAL";
  const estimatedTotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));

  const requisition = await prisma.requisition.create({
    data: {
      requestDate,
      neededBy: neededBy ?? undefined,
      departmentId: optionalText(formData, "departmentId"),
      purpose,
      justification: optionalText(formData, "justification"),
      priority,
      notes: optionalText(formData, "notes"),
      estimatedTotal: String(estimatedTotal),
      createdById: user.id,
      lines: {
        create: lines.map((line, index) => ({
          description: line.description,
          quantity: String(line.quantity),
          unit: line.unit,
          estimatedUnitPrice: String(line.unitPrice),
          lineTotal: String(roundMoney(line.quantity * line.unitPrice)),
          sortOrder: index,
        })),
      },
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.requisition.create",
    module: "procurement",
    entityType: "Requisition",
    entityId: requisition.id,
    description: `Raised requisition for ${purpose}`,
    newValue: { lines: lines.length, estimatedTotal },
    ipAddress: await auditContext(),
  });

  revalidateProcurement();
  redirect(`/procurement/requisitions/${requisition.id}?saved=created`);
}

export async function approveRequisitionAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.requisitions.approve")) return denied(t);

  const requisition = await prisma.requisition.findUnique({ where: { id: text(formData, "requisitionId") } });
  const returnTo = decisionReturnPath(formData);
  if (!requisition) return failure(t.procurement.validation.notFound);
  if (requisition.status !== "SUBMITTED") return failure(t.procurement.requisitions.validation.alreadyProcessed);
  if (requisition.createdById === user.id && !canBypassMakerChecker(user)) {
    return failure(t.procurement.requisitions.validation.sameApprover);
  }

  const decision = await prisma.requisition.updateMany({
    where: { id: requisition.id, status: "SUBMITTED" },
    data: {
      status: "APPROVED",
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: optionalText(formData, "decisionNote"),
    },
  });
  if (decision.count === 0) return failure(t.procurement.requisitions.validation.alreadyProcessed);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.requisition.approve",
    module: "procurement",
    entityType: "Requisition",
    entityId: requisition.id,
    description: `Approved requisition for ${requisition.purpose}`,
    oldValue: { status: requisition.status },
    newValue: { status: "APPROVED" },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/requisitions/${requisition.id}`);
  redirect(returnTo ?? `/procurement/requisitions/${requisition.id}?saved=approved`);
}

export async function rejectRequisitionAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.requisitions.approve")) return denied(t);

  const requisition = await prisma.requisition.findUnique({ where: { id: text(formData, "requisitionId") } });
  const returnTo = decisionReturnPath(formData);
  if (!requisition) return failure(t.procurement.validation.notFound);
  if (requisition.status !== "SUBMITTED") return failure(t.procurement.requisitions.validation.alreadyProcessed);
  if (requisition.createdById === user.id && !canBypassMakerChecker(user)) {
    return failure(t.procurement.requisitions.validation.sameApprover);
  }

  const decision = await prisma.requisition.updateMany({
    where: { id: requisition.id, status: "SUBMITTED" },
    data: {
      status: "REJECTED",
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: optionalText(formData, "decisionNote"),
    },
  });
  if (decision.count === 0) return failure(t.procurement.requisitions.validation.alreadyProcessed);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.requisition.reject",
    module: "procurement",
    entityType: "Requisition",
    entityId: requisition.id,
    description: `Rejected requisition for ${requisition.purpose}`,
    oldValue: { status: requisition.status },
    newValue: { status: "REJECTED", note: optionalText(formData, "decisionNote") ?? null },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/requisitions/${requisition.id}`);
  redirect(returnTo ?? `/procurement/requisitions/${requisition.id}?saved=rejected`);
}

export async function createRfqAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.rfq.create")) return denied(t);

  const requisition = await prisma.requisition.findUnique({
    where: { id: text(formData, "requisitionId") },
    include: { rfq: { select: { id: true } } },
  });
  if (!requisition) return failure(t.procurement.validation.notFound);
  if (requisition.status !== "APPROVED") return failure(t.procurement.requisitions.validation.notApproved);
  if (requisition.rfq) return failure(t.procurement.requisitions.rfqExists);

  const deadline = dateInput(formData, "deadline");
  const rfq = await prisma.rfq.create({
    data: {
      requisitionId: requisition.id,
      issuedAt: todayUtc(),
      deadline: deadline ?? undefined,
      notes: optionalText(formData, "notes"),
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.rfq.create",
    module: "procurement",
    entityType: "Rfq",
    entityId: rfq.id,
    description: `Issued RFQ for requisition ${requisition.purpose}`,
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/requisitions/${requisition.id}`);
  redirect(`/procurement/rfqs/${rfq.id}?saved=created`);
}

export async function recordQuotationAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.quotations.submit")) return denied(t);

  const rfq = await prisma.rfq.findUnique({
    where: { id: text(formData, "rfqId") },
    include: { quotations: { select: { supplierId: true } } },
  });
  if (!rfq) return failure(t.procurement.validation.notFound);
  if (rfq.status !== "OPEN") return failure(t.procurement.rfqs.validation.notOpen);

  const supplierId = text(formData, "supplierId");
  if (!supplierId) return failure(t.procurement.rfqs.validation.supplierRequired);
  if (rfq.quotations.some((quotation) => quotation.supplierId === supplierId)) {
    return failure(t.procurement.rfqs.validation.duplicateSupplier);
  }
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier || !supplier.isActive) return failure(t.procurement.rfqs.validation.supplierRequired);

  const descriptions = formData.getAll("quotationLineDescription");
  const quantities = formData.getAll("quotationLineQuantity");
  const prices = formData.getAll("quotationLineUnitPrice");
  const lines: { description: string; quantity: number; unitPrice: number }[] = [];
  for (let index = 0; index < descriptions.length; index += 1) {
    const descriptionValue = descriptions[index];
    const quantityValue = quantities[index];
    const priceValue = prices[index];
    const description = typeof descriptionValue === "string" ? descriptionValue.trim() : "";
    const quantityRaw = typeof quantityValue === "string" ? quantityValue.trim() : "";
    const priceRaw = typeof priceValue === "string" ? priceValue.trim() : "";
    if (!description && !quantityRaw && !priceRaw) continue;
    const quantity = Number(quantityRaw);
    const unitPrice = Number(priceRaw);
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      return failure(t.procurement.rfqs.validation.invalidLine);
    }
    lines.push({ description, quantity, unitPrice });
  }
  if (lines.length === 0) return failure(t.procurement.rfqs.validation.atLeastOneLine);

  const receivedAt = dateInput(formData, "receivedAt") ?? todayUtc();
  const total = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));

  const quotation = await prisma.quotation.create({
    data: {
      rfqId: rfq.id,
      supplierId,
      receivedAt,
      total: String(total),
      notes: optionalText(formData, "notes"),
      lines: {
        create: lines.map((line, index) => ({
          description: line.description,
          quantity: String(line.quantity),
          unitPrice: String(line.unitPrice),
          lineTotal: String(roundMoney(line.quantity * line.unitPrice)),
          sortOrder: index,
        })),
      },
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.quotation.create",
    module: "procurement",
    entityType: "Quotation",
    entityId: quotation.id,
    description: `Recorded quotation from ${supplier.name} totalling ${total}`,
    newValue: { supplier: supplier.name, total },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/rfqs/${rfq.id}`);
  redirect(`/procurement/rfqs/${rfq.id}?saved=quotation`);
}

export async function awardQuotationAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (
    !hasPermission(user, "procurement.quotations.evaluate") ||
    !hasPermission(user, "procurement.purchase_orders.create")
  ) {
    return denied(t);
  }

  const rfq = await prisma.rfq.findUnique({
    where: { id: text(formData, "rfqId") },
    include: {
      requisition: { select: { id: true } },
      quotations: { select: { id: true } },
    },
  });
  if (!rfq) return failure(t.procurement.validation.notFound);
  if (rfq.status !== "OPEN") return failure(t.procurement.rfqs.validation.alreadyAwarded);

  const quotation = await prisma.quotation.findUnique({
    where: { id: text(formData, "quotationId") },
    include: { supplier: { select: { id: true, name: true } }, lines: { orderBy: { sortOrder: "asc" } } },
  });
  if (!quotation || quotation.rfqId !== rfq.id) return failure(t.procurement.validation.notFound);
  if (quotation.status !== "RECEIVED") return failure(t.procurement.rfqs.validation.alreadyAwarded);
  if (quotation.lines.length === 0) return failure(t.procurement.rfqs.validation.atLeastOneLine);

  const expectedDate = dateInput(formData, "expectedDate");
  const po = await prisma.$transaction(async (tx) => {
    await tx.quotation.update({ where: { id: quotation.id }, data: { status: "SELECTED" } });
    await tx.quotation.updateMany({
      where: { rfqId: rfq.id, id: { not: quotation.id } },
      data: { status: "DECLINED" },
    });
    await tx.rfq.update({ where: { id: rfq.id }, data: { status: "AWARDED" } });

    const created = await tx.purchaseOrder.create({
      data: {
        quotationId: quotation.id,
        rfqId: rfq.id,
        requisitionId: rfq.requisition.id,
        supplierId: quotation.supplier.id,
        orderDate: todayUtc(),
        expectedDate: expectedDate ?? undefined,
        status: "SUBMITTED",
        subtotal: quotation.total,
        total: quotation.total,
        notes: optionalText(formData, "notes"),
        createdById: user.id,
        lines: {
          create: quotation.lines.map((line, index) => ({
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineTotal,
            sortOrder: index,
          })),
        },
      },
    });
    await ensureFinanceClearance(tx, {
      sourceType: "purchase_order",
      sourceId: created.id,
      departmentCode: "PROC",
      description: `Purchase order for ${quotation.supplier.name}`,
      amount: toAmount(created.total),
      requestedById: user.id,
    });
    return created;
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.purchase_order.create",
    module: "procurement",
    entityType: "PurchaseOrder",
    entityId: po.id,
    description: `Awarded RFQ to ${quotation.supplier.name} and created purchase order`,
    newValue: { supplier: quotation.supplier.name, total: toAmount(po.total) },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/rfqs/${rfq.id}`);
  redirect(`/procurement/purchase-orders/${po.id}?saved=created`);
}

export async function approvePurchaseOrderAction(
  _prev: ProcActionState,
  _formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.purchase_orders.approve")) return denied(t);
  return denied(t);
}

export async function rejectPurchaseOrderAction(
  _prev: ProcActionState,
  _formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.purchase_orders.approve")) return denied(t);
  return denied(t);
}

export async function createGoodsReceiptAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.receipts.create")) return denied(t);

  const poId = text(formData, "poId");
  if (!poId) return failure(t.procurement.receipts.validation.poRequired);
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { id: true, status: true } });
  if (!po) return failure(t.procurement.validation.notFound);
  if (po.status !== "APPROVED") return failure(t.procurement.receipts.validation.notApproved);
  if (!(await requireSourceClearance(prisma, "purchase_order", po.id))) {
    return failure(t.procurement.receipts.validation.notApproved);
  }

  const lineIds = formData.getAll("receiptLineId");
  const lineQuantities = formData.getAll("receiptLineQuantity");
  const receivedAt = dateInput(formData, "receivedAt") ?? todayUtc();

  let receiptId: string;
  try {
    receiptId = await prisma.$transaction(
      async (tx) => {
        if (!(await requireSourceClearance(tx, "purchase_order", po.id))) {
          throw new Error("CLEARANCE_REQUIRED");
        }
        const outstanding = await poOutstanding(tx, po.id);
        if (!outstanding) throw new Error("PO_NOT_FOUND");
        const byId = new Map(outstanding.map((line) => [line.id, line]));

        const lines: { poLineId: string; quantity: number }[] = [];
        for (let index = 0; index < lineIds.length; index += 1) {
          const lineIdValue = lineIds[index];
          const quantityValue = lineQuantities[index];
          const lineId = typeof lineIdValue === "string" ? lineIdValue : "";
          const raw = typeof quantityValue === "string" ? quantityValue.trim() : "";
          if (!lineId || raw.length === 0) continue;
          const quantity = Number(raw);
          if (!Number.isFinite(quantity) || quantity < 0) throw new Error("INVALID_LINE");
          if (quantity === 0) continue;
          const line = byId.get(lineId);
          if (!line) throw new Error("INVALID_LINE");
          if (quantity > line.remaining + 1e-9) throw new Error("OVER_QUANTITY");
          lines.push({ poLineId: lineId, quantity });
        }
        if (lines.length === 0) throw new Error("EMPTY_LINES");

        const created = await tx.goodsReceipt.create({
          data: {
            poId: po.id,
            receivedAt,
            deliveryNoteRef: optionalText(formData, "deliveryNoteRef"),
            notes: optionalText(formData, "notes"),
            status: "PENDING",
            createdById: user.id,
            lines: {
              create: lines.map((line) => ({ poLineId: line.poLineId, quantity: String(line.quantity) })),
            },
          },
        });
        return created.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "CLEARANCE_REQUIRED") {
      return failure(t.procurement.receipts.validation.notApproved);
    }
    if (code === "OVER_QUANTITY") {
      return failure(t.procurement.receipts.validation.overQuantity);
    }
    if (code === "EMPTY_LINES" || code === "INVALID_LINE") {
      return failure(t.procurement.receipts.validation.invalidLine);
    }
    throw error;
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.receipt.create",
    module: "procurement",
    entityType: "GoodsReceipt",
    entityId: receiptId,
    description: "Recorded goods receipt awaiting inspection",
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/purchase-orders/${po.id}`);
  redirect(`/procurement/receipts/${receiptId}?saved=created`);
}

export async function postGoodsReceiptAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.receipts.post")) return denied(t);

  const receiptId = text(formData, "receiptId");
  const receipt = await prisma.goodsReceipt.findUnique({ where: { id: receiptId } });
  if (!receipt) return failure(t.procurement.validation.notFound);
  if (receipt.status !== "PENDING") return failure(t.procurement.receipts.validation.alreadyPosted);
  if (receipt.createdById === user.id && !canBypassMakerChecker(user)) {
    return failure(t.procurement.receipts.validation.samePoster);
  }
  if (!(await requireSourceClearance(prisma, "purchase_order", receipt.poId))) {
    return failure(t.procurement.receipts.validation.notApproved);
  }

  let outcome: "posted" | "unavailable" | "overQuantity";
  try {
    outcome = await withSerializable(async (tx) => {
      const current = await tx.goodsReceipt.findUnique({
        where: { id: receiptId },
        include: { lines: { select: { poLineId: true, quantity: true } } },
      });
      if (!current || current.status !== "PENDING") return "unavailable";
      if (current.createdById === user.id && !canBypassMakerChecker(user)) return "unavailable";
      if (!(await requireSourceClearance(tx, "purchase_order", current.poId))) return "unavailable";

      await tx.purchaseOrder.update({
        where: { id: current.poId },
        data: { updatedAt: new Date() },
      });
      const outstanding = await poOutstanding(tx, current.poId);
      if (!outstanding) return "unavailable";
      const remainingByLine = new Map(outstanding.map((line) => [line.id, line.remaining]));
      const quantities = new Map<string, number>();
      for (const line of current.lines) {
        quantities.set(line.poLineId, (quantities.get(line.poLineId) ?? 0) + toAmount(line.quantity));
      }
      for (const [poLineId, quantity] of quantities) {
        if (quantity > (remainingByLine.get(poLineId) ?? 0) + 0.0005) return "overQuantity";
      }

      const updated = await tx.goodsReceipt.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: {
          status: "POSTED",
          inspectedById: user.id,
          inspectedAt: new Date(),
          inspectionNote: optionalText(formData, "inspectionNote"),
        },
      });
      return updated.count > 0 ? "posted" : "unavailable";
    });
  } catch {
    return failure(t.procurement.validation.generic);
  }
  if (outcome === "overQuantity") return failure(t.procurement.receipts.validation.overQuantity);
  if (outcome === "unavailable") return failure(t.procurement.receipts.validation.alreadyPosted);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.receipt.post",
    module: "procurement",
    entityType: "GoodsReceipt",
    entityId: receipt.id,
    description: `Posted goods receipt ${receipt.seq} after inspection`,
    oldValue: { status: receipt.status },
    newValue: { status: "POSTED" },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/receipts/${receipt.id}`);
  redirect(`/procurement/receipts/${receipt.id}?saved=posted`);
}

export async function createSupplierInvoiceAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.invoices.create")) return denied(t);

  const poId = text(formData, "poId");
  if (!poId) return failure(t.procurement.invoices.validation.notApproved);
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    select: { id: true, status: true, supplierId: true },
  });
  if (!po) return failure(t.procurement.validation.notFound);
  if (po.status !== "APPROVED") return failure(t.procurement.invoices.validation.notApproved);
  if (!(await requireSourceClearance(prisma, "purchase_order", po.id))) {
    return failure(t.procurement.invoices.validation.notApproved);
  }

  const invoiceNumberValue = text(formData, "invoiceNumber");
  if (!invoiceNumberValue) return failure(t.procurement.invoices.validation.invoiceNumberRequired);
  const invoiceDate = dateInput(formData, "invoiceDate") ?? todayUtc();
  const amount = numberValue(formData, "amount");
  if (!Number.isFinite(amount) || amount <= 0) return failure(t.procurement.invoices.validation.positive);

  let invoiceId: string;
  try {
    invoiceId = await prisma.$transaction(
      async (tx) => {
        if (!(await requireSourceClearance(tx, "purchase_order", po.id))) {
          throw new Error("CLEARANCE_REQUIRED");
        }
        const snapshot = await poMatchSnapshot(tx, po.id);
        if (!snapshot) throw new Error("PO_NOT_FOUND");
        if (!snapshot.hasPostedReceipt) throw new Error("NO_RECEIPT");
        if (roundMoney(amount) > snapshot.available + 0.005) throw new Error("AMOUNT_EXCEEDS");
        const duplicate = await tx.supplierInvoice.findUnique({
          where: { supplierId_invoiceNumber: { supplierId: po.supplierId, invoiceNumber: invoiceNumberValue } },
          select: { id: true },
        });
        if (duplicate) throw new Error("DUPLICATE_INVOICE");
        const invoice = await tx.supplierInvoice.create({
          data: {
            poId: po.id,
            supplierId: po.supplierId,
            invoiceNumber: invoiceNumberValue,
            invoiceDate,
            amount: String(roundMoney(amount)),
            status: "SUBMITTED",
            notes: optionalText(formData, "notes"),
            submittedById: user.id,
          },
        });
        await ensureFinanceClearance(tx, {
          sourceType: "supplier_invoice",
          sourceId: invoice.id,
          departmentCode: "PROC",
          description: `Supplier invoice ${invoice.invoiceNumber}`,
          amount: roundMoney(amount),
          requestedById: user.id,
        });
        return invoice.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return failure(t.procurement.invoices.validation.duplicateInvoice);
    }
    const code = error instanceof Error ? error.message : "";
    if (code === "CLEARANCE_REQUIRED") return failure(t.procurement.invoices.validation.notApproved);
    if (code === "PO_NOT_FOUND") return failure(t.procurement.validation.notFound);
    if (code === "NO_RECEIPT") return failure(t.procurement.invoices.validation.noReceipt);
    if (code === "AMOUNT_EXCEEDS") return failure(t.procurement.invoices.validation.amountExceeds);
    if (code === "DUPLICATE_INVOICE") return failure(t.procurement.invoices.validation.duplicateInvoice);
    throw error;
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.invoice.create",
    module: "procurement",
    entityType: "SupplierInvoice",
    entityId: invoiceId,
    description: `Recorded supplier invoice ${invoiceNumberValue} for ${roundMoney(amount)}`,
    newValue: { amount: roundMoney(amount), poId: po.id },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/purchase-orders/${po.id}`);
  redirect(`/procurement/invoices/${invoiceId}?saved=created`);
}

export async function approveSupplierInvoiceAction(
  _prev: ProcActionState,
  _formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.invoices.approve")) return denied(t);
  return denied(t);
}

export async function rejectSupplierInvoiceAction(
  _prev: ProcActionState,
  _formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.invoices.approve")) return denied(t);
  return denied(t);
}

export async function paySupplierInvoiceAction(
  _prev: ProcActionState,
  formData: FormData,
): Promise<ProcActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "procurement");
  const { t } = await getDictionary();
  if (!hasPermission(user, "procurement.invoices.pay")) return denied(t);

  const invoice = await prisma.supplierInvoice.findUnique({
    where: { id: text(formData, "invoiceId") },
    include: { supplier: { select: { name: true } } },
  });
  if (!invoice) return failure(t.procurement.validation.notFound);
  if (invoice.status === "PAID") return failure(t.procurement.invoices.validation.alreadyPaid);
  if (invoice.status !== "APPROVED") return failure(t.procurement.invoices.validation.notApproved);
  if (!(await requireSourceClearance(prisma, "supplier_invoice", invoice.id))) {
    return failure(t.procurement.invoices.validation.notApproved);
  }

  const methodRaw = text(formData, "paymentMethod");
  const paymentMethod = PAYMENT_METHODS.includes(methodRaw as (typeof PAYMENT_METHODS)[number])
    ? (methodRaw as (typeof PAYMENT_METHODS)[number])
    : "BANK_TRANSFER";
  const paymentReference =
    optionalText(formData, "paymentReference") ?? `${supplierInvoiceNumber(invoice.seq)}-${Date.now()}`;
  const paidAt = new Date();

  const paid = await prisma.$transaction(
    async (tx) => {
      if (!(await requireSourceClearance(tx, "supplier_invoice", invoice.id))) return false;
      const updated = await tx.supplierInvoice.updateMany({
        where: { id: invoice.id, status: "APPROVED" },
        data: {
          status: "PAID",
          paidById: user.id,
          paidAt,
          paymentMethod,
          paymentReference,
        },
      });
      if (updated.count === 0) return false;
      await postLedgerEntry(tx, {
        entryDate: todayUtc(),
        direction: "OUTFLOW",
        category: "PROCUREMENT",
        amount: toAmount(invoice.amount),
        description: `Supplier payment ${supplierInvoiceNumber(invoice.seq)} · ${invoice.supplier.name}`,
        sourceType: "supplier_invoice",
        sourceId: invoice.id,
        createdById: user.id,
      });
      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  if (!paid) return failure(t.procurement.invoices.validation.alreadyPaid);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "procurement.invoice.pay",
    module: "procurement",
    entityType: "SupplierInvoice",
    entityId: invoice.id,
    description: `Paid supplier invoice ${invoice.invoiceNumber} via ${paymentMethod}`,
    oldValue: { status: invoice.status },
    newValue: { status: "PAID", amount: toAmount(invoice.amount) },
    ipAddress: await auditContext(),
  });

  revalidateProcurement(`/procurement/invoices/${invoice.id}`);
  redirect(`/procurement/invoices/${invoice.id}?saved=paid`);
}

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess, canBypassMakerChecker } from "@/lib/hr/access";
import type { ChemActionState } from "@/lib/chemicals/form-state";
import {
  InsufficientStockError,
  stockSnapshot,
  withSerializable,
} from "@/lib/chemicals/ledger";
import { parseDateInput } from "@/lib/hr/format";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { decisionReturnPath } from "@/lib/system/approvals";

const UNITS = ["KG", "G", "L", "ML", "UNIT"] as const;
const ADJUSTMENT_TYPES = ["POSITIVE", "NEGATIVE"] as const;
const CODE_PATTERN = /^[A-Z0-9-]{2,20}$/;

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

function optionalNumberValue(formData: FormData, key: string): number | undefined {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : undefined;
}

function lineText(values: FormDataEntryValue[], index: number): string {
  const value = values[index];
  return typeof value === "string" ? value.trim() : "";
}

function lineNumber(values: FormDataEntryValue[], index: number): number {
  const raw = lineText(values, index);
  return raw.length > 0 ? Number(raw) : Number.NaN;
}

function denied(t: Dictionary): ChemActionState {
  return { status: "error", message: t.chemicals.validation.notAllowed };
}

function toFieldErrors(error: z.ZodError): ChemActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function revalidateChemicals(path?: string) {
  revalidatePath("/system/approvals");
  revalidatePath("/chemicals");
  revalidatePath("/chemicals/stock");
  revalidatePath("/chemicals/register");
  revalidatePath("/chemicals/receipts");
  revalidatePath("/chemicals/issues");
  revalidatePath("/chemicals/sales");
  revalidatePath("/chemicals/adjustments");
  revalidatePath("/chemicals/movements");
  revalidatePath("/dashboard");
  if (path) revalidatePath(path);
}

const requiredDate = (t: Dictionary) =>
  z.custom<Date>((value) => value instanceof Date, { message: t.chemicals.validation.dateInvalid });
const dateInput = (formData: FormData, key: string) => parseDateInput(formData.get(key));

export async function createChemicalAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.chemicals.manage")) return denied(t);

  const schema = z.object({
    code: z.string().trim().toUpperCase().regex(CODE_PATTERN, t.chemicals.validation.code),
    name: z.string().trim().min(3, t.chemicals.validation.nameMin).max(120),
    casNumber: z.string().trim().max(40).optional(),
    hazardClass: z.string().trim().max(60).optional(),
    baseUnit: z.enum(UNITS),
    reorderLevel: z.number().nonnegative(t.chemicals.validation.numberInvalid).max(1_000_000).optional(),
    gclaRegistration: z.string().trim().max(60).optional(),
    gclaPermitExpiry: z.date().nullable().optional(),
    sdsVersion: z.string().trim().max(40).optional(),
    defaultLocationId: z.string().optional(),
    notes: z.string().trim().max(2000).optional(),
  });

  const parsed = schema.safeParse({
    code: text(formData, "code"),
    name: text(formData, "name"),
    casNumber: optionalText(formData, "casNumber"),
    hazardClass: optionalText(formData, "hazardClass"),
    baseUnit: text(formData, "baseUnit") || "KG",
    reorderLevel: optionalNumberValue(formData, "reorderLevel"),
    gclaRegistration: optionalText(formData, "gclaRegistration"),
    gclaPermitExpiry: dateInput(formData, "gclaPermitExpiry"),
    sdsVersion: optionalText(formData, "sdsVersion"),
    defaultLocationId: optionalText(formData, "defaultLocationId"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const existing = await prisma.chemical.findUnique({ where: { code: data.code } });
  if (existing) {
    return { status: "error", fieldErrors: { code: [t.chemicals.validation.codeTaken] } };
  }

  const duplicateName = await prisma.chemical.findFirst({
    where: { name: { equals: data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicateName) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { name: [t.common.duplicateEntity] },
    };
  }

  if (data.defaultLocationId) {
    const location = await prisma.location.findUnique({ where: { id: data.defaultLocationId } });
    if (!location) {
      return { status: "error", fieldErrors: { defaultLocationId: [t.chemicals.validation.notFound] } };
    }
  }

  const chemical = await prisma.chemical.create({
    data: {
      code: data.code,
      name: data.name,
      casNumber: data.casNumber,
      hazardClass: data.hazardClass,
      baseUnit: data.baseUnit,
      reorderLevel: data.reorderLevel !== undefined ? String(data.reorderLevel) : undefined,
      gclaRegistration: data.gclaRegistration,
      gclaPermitExpiry: data.gclaPermitExpiry ?? undefined,
      sdsVersion: data.sdsVersion,
      defaultLocationId: data.defaultLocationId,
      notes: data.notes,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.chemical.create",
    module: "chemicals",
    entityType: "Chemical",
    entityId: chemical.id,
    description: `Registered chemical ${chemical.code} · ${chemical.name}`,
    newValue: {
      code: chemical.code,
      name: chemical.name,
      baseUnit: chemical.baseUnit,
      gclaRegistration: chemical.gclaRegistration,
    },
    ipAddress: await auditContext(),
  });

  revalidateChemicals("/chemicals/register");
  redirect(`/chemicals/register?saved=created`);
}

export async function createReceiptAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.receipts.create")) return denied(t);

  const schema = z.object({
    receivedDate: requiredDate(t),
    supplierName: z.string().trim().min(2, t.chemicals.validation.required).max(120),
    deliveryNoteRef: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse({
    receivedDate: dateInput(formData, "receivedDate"),
    supplierName: text(formData, "supplierName"),
    deliveryNoteRef: optionalText(formData, "deliveryNoteRef"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const chemicalIds = formData.getAll("lineChemicalId");
  const batchNumbers = formData.getAll("lineBatchNumber");
  const locationIds = formData.getAll("lineLocationId");
  const quantities = formData.getAll("lineQuantity");
  const expiryInputs = formData.getAll("lineExpiryDate");
  const sdsInputs = formData.getAll("lineSdsVersion");
  const costInputs = formData.getAll("lineUnitCost");

  if (chemicalIds.length === 0) {
    return { status: "error", message: t.chemicals.validation.atLeastOneLine };
  }

  const lines: {
    chemicalId: string;
    batchNumber: string;
    locationId: string;
    quantity: number;
    expiryDate: Date | null;
    sdsVersion?: string;
    unitCostTzs?: number;
  }[] = [];

  for (let index = 0; index < chemicalIds.length; index += 1) {
    const chemicalId = lineText(chemicalIds, index);
    const batchNumber = lineText(batchNumbers, index);
    const locationId = lineText(locationIds, index);
    const quantity = lineNumber(quantities, index);
    if (!chemicalId || !locationId) {
      return { status: "error", message: t.chemicals.validation.required };
    }
    if (!batchNumber || batchNumber.length > 40) {
      return { status: "error", message: t.chemicals.validation.batchNumber };
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { status: "error", message: t.chemicals.validation.positive };
    }
    const expiryRaw = expiryInputs[index];
    const expiryDate = parseDateInput(expiryRaw ?? null);
    const sdsVersion = typeof sdsInputs[index] === "string" ? String(sdsInputs[index]).trim() : "";
    const unitCost = lineNumber(costInputs, index);
    lines.push({
      chemicalId,
      batchNumber,
      locationId,
      quantity,
      expiryDate,
      sdsVersion: sdsVersion || undefined,
      unitCostTzs: Number.isFinite(unitCost) ? unitCost : undefined,
    });
  }

  const chemicalRecords = await prisma.chemical.findMany({
    where: { id: { in: [...new Set(lines.map((line) => line.chemicalId))] } },
    select: { id: true, code: true },
  });
  const locations = await prisma.location.findMany({
    where: { id: { in: [...new Set(lines.map((line) => line.locationId))] } },
    select: { id: true },
  });
  if (chemicalRecords.length !== new Set(lines.map((line) => line.chemicalId)).size || locations.length !== new Set(lines.map((line) => line.locationId)).size) {
    return { status: "error", message: t.chemicals.validation.notFound };
  }

  const existingBatches = await prisma.chemicalBatch.findMany({
    where: {
      OR: lines.map((line) => ({ chemicalId: line.chemicalId, batchNumber: line.batchNumber })),
    },
    select: { chemicalId: true, batchNumber: true },
  });
  const existingKeys = new Set(
    existingBatches.map((batch) => `${batch.chemicalId}::${batch.batchNumber.toLowerCase()}`),
  );
  for (const line of lines) {
    if (existingKeys.has(`${line.chemicalId}::${line.batchNumber.toLowerCase()}`)) {
      return { status: "error", message: t.chemicals.validation.batchExists };
    }
  }

  const receipt = await prisma.chemicalReceipt.create({
    data: {
      receivedDate: parsed.data.receivedDate,
      supplierName: parsed.data.supplierName,
      deliveryNoteRef: parsed.data.deliveryNoteRef,
      notes: parsed.data.notes,
      createdById: user.id,
      lines: {
        create: lines.map((line) => ({
          chemicalId: line.chemicalId,
          batchNumber: line.batchNumber,
          locationId: line.locationId,
          quantity: String(line.quantity),
          expiryDate: line.expiryDate ?? undefined,
          sdsVersion: line.sdsVersion,
          unitCostTzs: line.unitCostTzs !== undefined ? String(line.unitCostTzs) : undefined,
        })),
      },
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.receipt.create",
    module: "chemicals",
    entityType: "ChemicalReceipt",
    entityId: receipt.id,
    description: `Recorded goods receipt from ${receipt.supplierName} (${lines.length} line${lines.length === 1 ? "" : "s"})`,
    newValue: { supplier: receipt.supplierName, lines: lines.length },
    ipAddress: await auditContext(),
  });

  revalidateChemicals("/chemicals/receipts");
  redirect(`/chemicals/receipts/${receipt.id}?saved=created`);
}

export async function postReceiptAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.receipts.post")) return denied(t);

  const receiptId = text(formData, "receiptId");
  const receipt = await prisma.chemicalReceipt.findUnique({
    where: { id: receiptId },
    include: { lines: { include: { chemical: { select: { code: true } } } } },
  });
  if (!receipt) return { status: "error", message: t.chemicals.validation.notFound };
  if (receipt.status !== "PENDING") return { status: "error", message: t.chemicals.validation.alreadyPosted };
  if (receipt.createdById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.chemicals.validation.sameApprover };
  }

  try {
    await withSerializable(async (tx) => {
      for (const line of receipt.lines) {
        const batch = await tx.chemicalBatch.create({
          data: {
            chemicalId: line.chemicalId,
            batchNumber: line.batchNumber,
            locationId: line.locationId,
            supplierName: receipt.supplierName,
            receivedAt: receipt.receivedDate,
            expiryDate: line.expiryDate,
            sdsVersion: line.sdsVersion,
            unitCostTzs: line.unitCostTzs,
          },
        });
        await tx.chemicalMovement.create({
          data: {
            type: "RECEIPT",
            chemicalId: line.chemicalId,
            batchId: batch.id,
            quantity: line.quantity,
            balanceAfter: line.quantity,
            sourceType: "receipt",
            sourceId: receipt.id,
            note: `Goods receipt from ${receipt.supplierName}`,
            createdById: user.id,
          },
        });
        await tx.chemicalReceiptLine.update({
          where: { id: line.id },
          data: { batchId: batch.id },
        });
      }
      await tx.chemicalReceipt.update({
        where: { id: receipt.id },
        data: { status: "POSTED", postedById: user.id, postedAt: new Date() },
      });
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002") {
      return { status: "error", message: t.chemicals.validation.batchExists };
    }
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.receipt.post",
    module: "chemicals",
    entityType: "ChemicalReceipt",
    entityId: receipt.id,
    description: `Posted goods receipt from ${receipt.supplierName} to the stock ledger`,
    oldValue: { status: receipt.status },
    newValue: { status: "POSTED", lines: receipt.lines.length },
    ipAddress: await auditContext(),
  });

  revalidateChemicals(`/chemicals/receipts/${receipt.id}`);
  redirect(`/chemicals/receipts/${receipt.id}?saved=posted`);
}

export async function createIssueAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.issues.create")) return denied(t);

  const schema = z.object({
    issueDate: requiredDate(t),
    requestedFor: z.string().trim().min(2, t.chemicals.validation.required).max(120),
    purpose: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse({
    issueDate: dateInput(formData, "issueDate"),
    requestedFor: text(formData, "requestedFor"),
    purpose: optionalText(formData, "purpose"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const batchIds = formData.getAll("lineBatchId");
  const quantities = formData.getAll("lineQuantity");
  if (batchIds.length === 0) {
    return { status: "error", message: t.chemicals.validation.atLeastOneLine };
  }

  const lines: { batchId: string; quantity: number }[] = [];
  for (let index = 0; index < batchIds.length; index += 1) {
    const batchId = lineText(batchIds, index);
    const quantity = lineNumber(quantities, index);
    if (!batchId) return { status: "error", message: t.chemicals.validation.required };
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { status: "error", message: t.chemicals.validation.positive };
    }
    lines.push({ batchId, quantity });
  }

  const batches = await prisma.chemicalBatch.findMany({
    where: { id: { in: [...new Set(lines.map((line) => line.batchId))] } },
    select: { id: true },
  });
  if (batches.length !== new Set(lines.map((line) => line.batchId)).size) {
    return { status: "error", message: t.chemicals.validation.notFound };
  }

  let issue;
  try {
    issue = await withSerializable(async (tx) => {
      const { balances, reservations } = await stockSnapshot(
        tx,
        lines.map((line) => line.batchId),
      );
      const requested = new Map<string, number>();
      for (const line of lines) {
        requested.set(line.batchId, (requested.get(line.batchId) ?? 0) + line.quantity);
      }
      for (const [batchId, quantity] of requested) {
        const available = (balances.get(batchId) ?? 0) - (reservations.get(batchId) ?? 0);
        if (quantity > available + 1e-9) throw new InsufficientStockError();
      }

      return tx.chemicalIssue.create({
        data: {
          issueDate: parsed.data.issueDate,
          requestedFor: parsed.data.requestedFor,
          purpose: parsed.data.purpose,
          notes: parsed.data.notes,
          requestedById: user.id,
          lines: {
            create: lines.map((line) => ({ batchId: line.batchId, quantity: String(line.quantity) })),
          },
        },
      });
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return { status: "error", message: t.chemicals.validation.insufficientStock };
    }
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    entityType: "ChemicalIssue",
    entityId: issue.id,
    action: "chemicals.issue.create",
    module: "chemicals",
    description: `Requested chemical issue for ${issue.requestedFor} (${lines.length} line${lines.length === 1 ? "" : "s"})`,
    newValue: { requestedFor: issue.requestedFor, lines: lines.length },
    ipAddress: await auditContext(),
  });

  revalidateChemicals("/chemicals/issues");
  redirect(`/chemicals/issues/${issue.id}?saved=created`);
}

export async function approveIssueAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.issues.approve")) return denied(t);

  const issueId = text(formData, "issueId");
  const returnTo = decisionReturnPath(formData);
  const issue = await prisma.chemicalIssue.findUnique({
    where: { id: issueId },
    include: { lines: { include: { batch: { include: { chemical: true } } } } },
  });
  if (!issue) return { status: "error", message: t.chemicals.validation.notFound };
  if (issue.status !== "PENDING") return { status: "error", message: t.chemicals.validation.invalidTransition };
  if (issue.requestedById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.chemicals.validation.sameApprover };
  }

  try {
    await withSerializable(async (tx) => {
      const current = await tx.chemicalIssue.findUnique({
        where: { id: issueId },
        include: { lines: { include: { batch: { include: { chemical: true } } } } },
      });
      if (
        !current ||
        current.status !== "PENDING" ||
        (current.requestedById === user.id && !canBypassMakerChecker(user))
      ) {
        throw new Error("Invalid chemical issue transition");
      }

      const batchIds = [...new Set(current.lines.map((line) => line.batchId))];
      const { balances, reservations } = await stockSnapshot(tx, batchIds);
      const ownReservations = new Map<string, number>();
      for (const line of current.lines) {
        ownReservations.set(line.batchId, (ownReservations.get(line.batchId) ?? 0) + Number(line.quantity));
      }

      const posted = new Map<string, number>();
      for (const line of current.lines) {
        const balance = balances.get(line.batchId) ?? 0;
        const reservedForOthers = Math.max(
          0,
          (reservations.get(line.batchId) ?? 0) - (ownReservations.get(line.batchId) ?? 0),
        );
        const alreadyPosted = posted.get(line.batchId) ?? 0;
        const quantity = Number(line.quantity);
        const available = balance - reservedForOthers - alreadyPosted;
        if (quantity > available + 1e-9) throw new InsufficientStockError();
        const balanceAfter = balance - alreadyPosted - quantity;
        posted.set(line.batchId, alreadyPosted + quantity);
        await tx.chemicalMovement.create({
          data: {
            type: "ISSUE",
            chemicalId: line.batch.chemicalId,
            batchId: line.batchId,
            quantity: line.quantity,
            balanceAfter: String(balanceAfter),
            sourceType: "issue",
            sourceId: current.id,
            note: current.purpose ?? `Issued to ${current.requestedFor}`,
            createdById: user.id,
          },
        });
      }
      const updated = await tx.chemicalIssue.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date() },
      });
      if (updated.count === 0) throw new Error("Invalid chemical issue transition");
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return { status: "error", message: t.chemicals.validation.insufficientStock };
    }
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.issue.approve",
    module: "chemicals",
    entityType: "ChemicalIssue",
    entityId: issue.id,
    description: `Approved chemical issue for ${issue.requestedFor}`,
    oldValue: { status: issue.status },
    newValue: { status: "APPROVED" },
    ipAddress: await auditContext(),
  });

  revalidateChemicals(`/chemicals/issues/${issue.id}`);
  redirect(returnTo ?? `/chemicals/issues/${issue.id}?saved=approved`);
}

export async function rejectIssueAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.issues.approve")) return denied(t);

  const issueId = text(formData, "issueId");
  const returnTo = decisionReturnPath(formData);
  const decisionNote = optionalText(formData, "decisionNote");
  const issue = await prisma.chemicalIssue.findUnique({ where: { id: issueId } });
  if (!issue) return { status: "error", message: t.chemicals.validation.notFound };
  if (issue.requestedById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.chemicals.validation.sameApprover };
  }
  if (issue.status !== "PENDING") return { status: "error", message: t.chemicals.validation.invalidTransition };

  try {
    const updated = await withSerializable((tx) => tx.chemicalIssue.updateMany({
      where: { id: issue.id, status: "PENDING" },
      data: {
        status: "REJECTED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote,
      },
    }));
    if (updated.count === 0) return { status: "error", message: t.chemicals.validation.invalidTransition };
  } catch {
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.issue.reject",
    module: "chemicals",
    entityType: "ChemicalIssue",
    entityId: issue.id,
    description: `Rejected chemical issue for ${issue.requestedFor}`,
    oldValue: { status: issue.status },
    newValue: { status: "REJECTED", decisionNote },
    ipAddress: await auditContext(),
  });

  revalidateChemicals(`/chemicals/issues/${issue.id}`);
  redirect(returnTo ?? `/chemicals/issues/${issue.id}?saved=rejected`);
}

export async function createSaleAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.sales.create")) return denied(t);

  const schema = z.object({
    saleDate: requiredDate(t),
    customerName: z.string().trim().min(2, t.chemicals.validation.required).max(120),
    customerContact: z.string().trim().max(80).optional(),
    batchId: z.string().min(1, t.chemicals.validation.required),
    quantity: z.number().positive(t.chemicals.validation.positive).max(1_000_000),
    unitPriceTzs: z.number().positive(t.chemicals.validation.positive).max(1_000_000_000),
    notes: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse({
    saleDate: dateInput(formData, "saleDate"),
    customerName: text(formData, "customerName"),
    customerContact: optionalText(formData, "customerContact"),
    batchId: text(formData, "batchId"),
    quantity: numberValue(formData, "quantity"),
    unitPriceTzs: numberValue(formData, "unitPriceTzs"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const batch = await prisma.chemicalBatch.findUnique({
    where: { id: data.batchId },
    include: { chemical: true },
  });
  if (!batch) return { status: "error", fieldErrors: { batchId: [t.chemicals.validation.notFound] } };

  let saleId = "";
  try {
    saleId = await withSerializable(async (tx) => {
      const { balances, reservations } = await stockSnapshot(tx, [batch.id]);
      const balance = balances.get(batch.id) ?? 0;
      const available = balance - (reservations.get(batch.id) ?? 0);
      if (data.quantity > available + 1e-9) throw new InsufficientStockError();
      const sale = await tx.chemicalSale.create({
        data: {
          saleDate: data.saleDate,
          customerName: data.customerName,
          customerContact: data.customerContact,
          batchId: batch.id,
          quantity: String(data.quantity),
          unitPriceTzs: String(data.unitPriceTzs),
          status: "SUBMITTED",
          notes: data.notes,
          createdById: user.id,
        },
      });

      const customer =
        (await tx.customer.findFirst({
          where: { name: { equals: data.customerName, mode: "insensitive" } },
        })) ??
        (await tx.customer.create({
          data: {
            name: data.customerName,
            phone: data.customerContact ?? null,
            createdById: user.id,
          },
        }));
      const financeTotal = roundMoney(data.quantity * data.unitPriceTzs);
      await tx.financeSale.create({
        data: {
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: data.customerContact,
          saleDate: data.saleDate,
          status: "SUBMITTED",
          taxTreatment: "UNSPECIFIED",
          taxRate: "0",
          subtotal: String(financeTotal),
          discountTotal: "0",
          taxAmount: "0",
          total: String(financeTotal),
          sourceType: "chemical_sale",
          sourceId: sale.id,
          notes: data.notes,
          createdById: user.id,
          lines: {
            create: [
              {
                description: `${batch.chemical.code} · ${batch.chemical.name}`,
                quantity: String(data.quantity),
                unitPrice: String(data.unitPriceTzs),
                discount: "0",
                lineTotal: String(financeTotal),
              },
            ],
          },
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "chemical_sale",
        sourceId: sale.id,
        departmentCode: "CHEM",
        description: `Chemical sale to ${data.customerName}`,
        amount: financeTotal,
        requestedById: user.id,
      });
      return sale.id;
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return { status: "error", fieldErrors: { quantity: [t.chemicals.validation.insufficientStock] } };
    }
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.sale.create",
    module: "chemicals",
    entityType: "ChemicalSale",
    entityId: saleId,
    description: `Chemical sale of ${data.quantity} ${batch.chemical.baseUnit} of ${batch.chemical.code} to ${data.customerName}`,
    newValue: {
      batch: batch.batchNumber,
      quantity: String(data.quantity),
      unitPriceTzs: String(data.unitPriceTzs),
    },
    ipAddress: await auditContext(),
  });

  revalidateChemicals("/chemicals/sales");
  redirect(`/chemicals/sales/${saleId}?saved=created`);
}

export async function createAdjustmentAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.adjustments.create")) return denied(t);

  const schema = z.object({
    adjustmentDate: requiredDate(t),
    batchId: z.string().min(1, t.chemicals.validation.required),
    type: z.enum(ADJUSTMENT_TYPES),
    quantity: z.number().positive(t.chemicals.validation.positive).max(1_000_000),
    reason: z.string().trim().min(5, t.chemicals.validation.nameMin).max(1000),
  });
  const parsed = schema.safeParse({
    adjustmentDate: dateInput(formData, "adjustmentDate"),
    batchId: text(formData, "batchId"),
    type: text(formData, "type") || "POSITIVE",
    quantity: numberValue(formData, "quantity"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const batch = await prisma.chemicalBatch.findUnique({ where: { id: data.batchId } });
  if (!batch) return { status: "error", fieldErrors: { batchId: [t.chemicals.validation.notFound] } };

  const adjustment = await prisma.chemicalAdjustment.create({
    data: {
      adjustmentDate: data.adjustmentDate,
      batchId: data.batchId,
      type: data.type,
      quantity: String(data.quantity),
      reason: data.reason,
      requestedById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.adjustment.create",
    module: "chemicals",
    entityType: "ChemicalAdjustment",
    entityId: adjustment.id,
    description: `Requested ${data.type === "POSITIVE" ? "positive" : "negative"} stock adjustment on batch ${batch.batchNumber}`,
    newValue: { type: data.type, quantity: String(data.quantity) },
    ipAddress: await auditContext(),
  });

  revalidateChemicals("/chemicals/adjustments");
  redirect(`/chemicals/adjustments/${adjustment.id}?saved=created`);
}

export async function approveAdjustmentAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.adjustments.approve")) return denied(t);

  const adjustmentId = text(formData, "adjustmentId");
  const returnTo = decisionReturnPath(formData);
  const adjustment = await prisma.chemicalAdjustment.findUnique({
    where: { id: adjustmentId },
    include: { batch: { include: { chemical: true } } },
  });
  if (!adjustment) return { status: "error", message: t.chemicals.validation.notFound };
  if (adjustment.status !== "PENDING") {
    return { status: "error", message: t.chemicals.validation.invalidTransition };
  }
  if (adjustment.requestedById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.chemicals.validation.sameApprover };
  }

  let outcome: "approved" | "invalid" | "self";
  try {
    outcome = await withSerializable(async (tx) => {
      const current = await tx.chemicalAdjustment.findUnique({
        where: { id: adjustmentId },
        include: { batch: { include: { chemical: true } } },
      });
      if (!current || current.status !== "PENDING") return "invalid";
      if (current.requestedById === user.id && !canBypassMakerChecker(user)) return "self";
      const { balances, reservations } = await stockSnapshot(tx, [current.batchId]);
      const balance = balances.get(current.batchId) ?? 0;
      const reserved = reservations.get(current.batchId) ?? 0;
      const quantity = Number(current.quantity);
      if (current.type === "NEGATIVE" && quantity > balance - reserved + 1e-9) {
        throw new InsufficientStockError();
      }
      const balanceAfter = current.type === "POSITIVE" ? balance + quantity : balance - quantity;
      await tx.chemicalMovement.create({
        data: {
          type: current.type === "POSITIVE" ? "ADJUSTMENT_POSITIVE" : "ADJUSTMENT_NEGATIVE",
          chemicalId: current.batch.chemicalId,
          batchId: current.batchId,
          quantity: current.quantity,
          balanceAfter: String(balanceAfter),
          sourceType: "adjustment",
          sourceId: current.id,
          note: current.reason,
          createdById: user.id,
        },
      });
      const updated = await tx.chemicalAdjustment.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: { status: "APPROVED", decidedById: user.id, decidedAt: new Date() },
      });
      if (updated.count === 0) throw new Error("Invalid chemical adjustment transition");
      return "approved";
    });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return { status: "error", message: t.chemicals.validation.insufficientStock };
    }
    return { status: "error", message: t.chemicals.validation.concurrency };
  }
  if (outcome === "self") return { status: "error", message: t.chemicals.validation.sameApprover };
  if (outcome === "invalid") return { status: "error", message: t.chemicals.validation.invalidTransition };

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.adjustment.approve",
    module: "chemicals",
    entityType: "ChemicalAdjustment",
    entityId: adjustment.id,
    description: `Approved stock adjustment on batch ${adjustment.batch.batchNumber}`,
    oldValue: { status: adjustment.status },
    newValue: { status: "APPROVED", type: adjustment.type, quantity: String(adjustment.quantity) },
    ipAddress: await auditContext(),
  });

  revalidateChemicals(`/chemicals/adjustments/${adjustment.id}`);
  redirect(returnTo ?? `/chemicals/adjustments/${adjustment.id}?saved=approved`);
}

export async function rejectAdjustmentAction(
  _prev: ChemActionState,
  formData: FormData,
): Promise<ChemActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "chemicals");
  const { t } = await getDictionary();
  if (!hasPermission(user, "chemical.adjustments.approve")) return denied(t);

  const adjustmentId = text(formData, "adjustmentId");
  const returnTo = decisionReturnPath(formData);
  const decisionNote = optionalText(formData, "decisionNote");
  const adjustment = await prisma.chemicalAdjustment.findUnique({ where: { id: adjustmentId } });
  if (!adjustment) return { status: "error", message: t.chemicals.validation.notFound };
  if (adjustment.status !== "PENDING") {
    return { status: "error", message: t.chemicals.validation.invalidTransition };
  }
  if (adjustment.requestedById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.chemicals.validation.sameApprover };
  }

  try {
    const updated = await withSerializable((tx) => tx.chemicalAdjustment.updateMany({
      where: { id: adjustment.id, status: "PENDING" },
      data: {
        status: "REJECTED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote,
      },
    }));
    if (updated.count === 0) {
      return { status: "error", message: t.chemicals.validation.invalidTransition };
    }
  } catch {
    return { status: "error", message: t.chemicals.validation.concurrency };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "chemicals.adjustment.reject",
    module: "chemicals",
    entityType: "ChemicalAdjustment",
    entityId: adjustment.id,
    description: "Rejected chemical stock adjustment",
    oldValue: { status: adjustment.status },
    newValue: { status: "REJECTED", decisionNote },
    ipAddress: await auditContext(),
  });

  revalidateChemicals(`/chemicals/adjustments/${adjustment.id}`);
  redirect(returnTo ?? `/chemicals/adjustments/${adjustment.id}?saved=rejected`);
}

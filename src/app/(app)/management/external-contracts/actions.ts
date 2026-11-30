"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, type ExternalContract } from "@prisma/client";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess } from "@/lib/hr/access";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { roundMoney } from "@/lib/finance/format";
import { withSerializable } from "@/lib/finance/ledger";
import { fileFromFormData, storeHrFile } from "@/lib/hr/documents";
import { parseDateInput } from "@/lib/hr/format";
import type { HrActionState } from "@/lib/hr/form-state";

const CATEGORIES = ["SUPPLIER", "CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT", "PARTNER", "OTHER"] as const;
const CLAIMABLE_CATEGORIES = ["CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT"] as const;
const COMMITTED_EXPENSE_STATUSES = ["SUBMITTED", "APPROVED", "PAID"] as const;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string): string | undefined {
  const value = text(formData, key);
  return value || undefined;
}

function failure(message: string): HrActionState {
  return { status: "error", message };
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value, (_key, item) => item instanceof Date ? item.toISOString() : item)) as Prisma.InputJsonValue;
}

async function auditContext() {
  return clientInfoFromHeaders(await headers()).ipAddress;
}

function schema(t: Dictionary) {
  return z.object({
    title: z.string().trim().min(3, t.management.validation.nameMin).max(160),
    reference: z.string().trim().min(3, t.management.validation.required).max(80),
    externalParty: z.string().trim().min(2, t.management.validation.required).max(160),
    contactName: z.string().trim().max(120).optional(),
    contactPhone: z.string().trim().max(40).optional(),
    contactEmail: z.string().trim().email(t.management.validation.emailInvalid).optional(),
    category: z.enum(CATEGORIES),
    contractType: z.string().trim().max(100).optional(),
    description: z.string().trim().max(4000).optional(),
    startDate: z.date(),
    endDate: z.date().nullable(),
    valueTzs: z.number().nonnegative(t.finance.validation.numberInvalid).max(1_000_000_000_000).nullable(),
    terms: z.string().trim().max(8000).optional(),
  });
}

function parse(formData: FormData, t: Dictionary) {
  const value = optionalText(formData, "valueTzs");
  return schema(t).safeParse({
    title: text(formData, "title"),
    reference: text(formData, "reference"),
    externalParty: text(formData, "externalParty"),
    contactName: optionalText(formData, "contactName"),
    contactPhone: optionalText(formData, "contactPhone"),
    contactEmail: optionalText(formData, "contactEmail"),
    category: text(formData, "category"),
    contractType: optionalText(formData, "contractType"),
    description: optionalText(formData, "description"),
    startDate: parseDateInput(formData.get("startDate")),
    endDate: parseDateInput(formData.get("endDate")),
    valueTzs: value ? Number(value) : null,
    terms: optionalText(formData, "terms"),
  });
}

function touch(path?: string) {
  revalidatePath("/management/external-contracts");
  revalidatePath("/management");
  revalidatePath("/finance/clearance");
  if (path) revalidatePath(path);
}

export async function createExternalContractAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.create")) return failure(t.management.errors.notAllowed);

  const parsed = parse(formData, t);
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const data = {
    ...parsed.data,
    valueTzs: parsed.data.valueTzs === null ? null : roundMoney(parsed.data.valueTzs),
  };
  if (data.valueTzs !== null && data.valueTzs < 0.01) return failure(t.finance.validation.positive);
  if (data.endDate && data.endDate < data.startDate) {
    return { status: "error", fieldErrors: { endDate: [t.management.validation.dateOrder] } };
  }

  const duplicate = await prisma.externalContract.findUnique({ where: { reference: data.reference } });
  if (duplicate) return { status: "error", fieldErrors: { reference: [t.management.externalContracts.referenceExists] } };

  const duplicateTitle = await prisma.externalContract.findFirst({
    where: { title: { equals: data.title, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicateTitle) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { title: [t.common.duplicateEntity] },
    };
  }

  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return failure(stored.error);

  let contract: ExternalContract;
  try {
    contract = await prisma.$transaction(async (tx) => {
      const created = await tx.externalContract.create({
        data: { ...data, status: "DRAFT", createdById: user.id },
      });
      await tx.externalContractEvent.create({
        data: {
          contractId: created.id,
          actorId: user.id,
          action: "CREATED",
          description: `Created external contract ${created.reference}`,
          newValue: jsonValue(data),
        },
      });
      if (stored.upload) {
        await tx.hrDocument.create({
          data: { title: data.title, ...stored.upload, externalContractId: created.id, uploadedById: user.id },
        });
      }
      if (data.valueTzs && data.valueTzs > 0) {
        await ensureFinanceClearance(tx, {
          sourceType: "external_contract",
          sourceId: created.id,
          departmentCode: "MGMT",
          description: `External contract ${created.reference} — ${created.externalParty}`,
          amount: data.valueTzs,
          requestedById: user.id,
        });
      }
      return created;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return {
        status: "error",
        message: t.common.duplicateEntity,
        fieldErrors: { reference: [t.management.externalContracts.referenceExists] },
      };
    }
    throw error;
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.created",
    module: "management",
    entityType: "ExternalContract",
    entityId: contract.id,
    description: `Created external contract ${contract.reference} for ${contract.externalParty}`,
    newValue: jsonValue(data),
    ipAddress: await auditContext(),
  });
  touch(`/management/external-contracts/${contract.id}`);
  redirect(`/management/external-contracts/${contract.id}?saved=created`);
}

export async function updateExternalContractAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.edit")) return failure(t.management.errors.notAllowed);

  const id = text(formData, "id");
  const existing = await prisma.externalContract.findUnique({ where: { id } });
  if (!existing) return failure(t.management.errors.notFound);
  if (existing.status === "ARCHIVED") return failure(t.management.externalContracts.archivedNotice);

  const parsed = parse(formData, t);
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  const data = {
    ...parsed.data,
    valueTzs: parsed.data.valueTzs === null ? null : roundMoney(parsed.data.valueTzs),
  };
  if (data.valueTzs !== null && data.valueTzs < 0.01) return failure(t.finance.validation.positive);
  if (data.endDate && data.endDate < data.startDate) {
    return { status: "error", fieldErrors: { endDate: [t.management.validation.dateOrder] } };
  }
  const duplicate = await prisma.externalContract.findFirst({ where: { reference: data.reference, id: { not: id } } });
  if (duplicate) return { status: "error", fieldErrors: { reference: [t.management.externalContracts.referenceExists] } };

  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return failure(stored.error);

  let outcome: "updated" | "unavailable" | "belowClaims" | "referenceLocked";
  try {
    outcome = await withSerializable(async (tx) => {
    const current = await tx.externalContract.findUnique({ where: { id } });
    if (!current || current.status === "ARCHIVED") return "unavailable";
    const commitments = await tx.expense.aggregate({
      where: {
        supportingRef: current.reference,
        category: "PROFESSIONAL",
        status: { in: [...COMMITTED_EXPENSE_STATUSES] },
      },
      _sum: { amount: true },
    });
    const committed = Number(commitments._sum.amount ?? 0);
    if (committed > 0 && current.reference !== data.reference) return "referenceLocked";
    if (data.valueTzs !== null && data.valueTzs < committed - 0.005) return "belowClaims";
    const valueChanged = Number(current.valueTzs ?? 0) !== Number(data.valueTzs ?? 0);
    const sourceChanged = valueChanged ||
      current.reference !== data.reference ||
      current.externalParty !== data.externalParty;
    const status = sourceChanged && current.status === "ACTIVE" ? "DRAFT" as const : undefined;
    const result = await tx.externalContract.updateMany({
      where: { id, status: { not: "ARCHIVED" } },
      data: { ...data, status },
    });
    if (result.count === 0) return "unavailable";
    await tx.externalContractEvent.create({
      data: {
        contractId: id,
        actorId: user.id,
        action: "UPDATED",
        description: sourceChanged && status === "DRAFT"
          ? `Financial details changed; external contract ${data.reference} returned to draft`
          : `Updated external contract ${data.reference}`,
        oldValue: jsonValue(current),
        newValue: jsonValue({ ...data, status }),
      },
    });
    if (stored.upload) {
      await tx.hrDocument.create({
        data: { title: data.title, ...stored.upload, externalContractId: id, uploadedById: user.id },
      });
    }
    if (sourceChanged || (data.valueTzs ?? 0) > 0) {
      if ((data.valueTzs ?? 0) > 0) {
        await ensureFinanceClearance(tx, {
          sourceType: "external_contract",
          sourceId: id,
          departmentCode: "MGMT",
          description: `External contract ${data.reference} — ${data.externalParty}`,
          amount: data.valueTzs ?? 0,
          requestedById: user.id,
          forceRefresh: sourceChanged,
        });
      } else {
        const clearance = await tx.financeClearance.findUnique({
          where: { sourceType_sourceId: { sourceType: "external_contract", sourceId: id } },
        });
        if (clearance) {
          await tx.financeClearance.update({
            where: { id: clearance.id },
            data: {
              amount: 0,
              requestedById: user.id,
              status: "CLEARED",
              decidedById: null,
              decidedAt: null,
              decisionNote: null,
            },
          });
          await tx.financeClearanceEvent.create({
            data: {
              clearanceId: clearance.id,
              actorId: user.id,
              action: "AMOUNT_CHANGED",
              note: "Contract value removed; no Finance clearance is required for a zero value.",
            },
          });
        }
      }
    }
    return "updated";
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "error", fieldErrors: { reference: [t.management.externalContracts.referenceExists] } };
    }
    throw error;
  }
  if (outcome === "unavailable") return failure(t.management.externalContracts.archivedNotice);
  if (outcome === "belowClaims") return failure(t.management.externalContracts.valueBelowClaims);
  if (outcome === "referenceLocked") return failure(t.management.externalContracts.referenceLocked);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.updated",
    module: "management",
    entityType: "ExternalContract",
    entityId: id,
    description: `Updated external contract ${data.reference}`,
    ipAddress: await auditContext(),
  });
  touch(`/management/external-contracts/${id}`);
  redirect(`/management/external-contracts/${id}?saved=updated`);
}

export async function createExternalContractExpenseAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.edit")) return failure(t.management.errors.notAllowed);

  const contractId = text(formData, "contractId");
  const expenseDate = parseDateInput(formData.get("expenseDate"));
  const parsed = z.object({
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000_000),
    description: z.string().trim().min(3, t.management.validation.required).max(500),
  }).safeParse({
    amount: Number(text(formData, "amount")),
    description: text(formData, "description"),
  });
  if (!parsed.success) return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  if (!expenseDate) return { status: "error", fieldErrors: { expenseDate: [t.management.validation.dateInvalid] } };
  const amount = roundMoney(parsed.data.amount);
  if (amount < 0.01) return failure(t.finance.validation.positive);

  let outcome: { expenseId: string } | "notFound" | "notActive" | "notClaimable" | "clearance" | "date" | "capacity";
  try {
    outcome = await withSerializable(async (tx) => {
      const current = await tx.externalContract.findUnique({ where: { id: contractId } });
      if (!current || current.status === "ARCHIVED") return "notFound";
      if (current.status !== "ACTIVE") return "notActive";
      if (!CLAIMABLE_CATEGORIES.some((category) => category === current.category)) return "notClaimable";
      if (expenseDate < current.startDate || (current.endDate && expenseDate > current.endDate)) return "date";
      const value = Number(current.valueTzs ?? 0);
      if (value <= 0) return "notClaimable";
      await tx.externalContract.update({ where: { id: current.id }, data: { updatedAt: new Date() } });
      if (!(await requireSourceClearance(tx, "external_contract", current.id))) return "clearance";
      const commitments = await tx.expense.aggregate({
        where: {
          supportingRef: current.reference,
          category: "PROFESSIONAL",
          status: { in: [...COMMITTED_EXPENSE_STATUSES] },
        },
        _sum: { amount: true },
      });
      const committed = Number(commitments._sum.amount ?? 0);
      if (amount > value - committed + 0.005) return "capacity";
      const department = await tx.department.findUnique({ where: { code: "MGMT" }, select: { id: true } });
      const expense = await tx.expense.create({
        data: {
          expenseDate,
          category: "PROFESSIONAL",
          departmentId: department?.id,
          payee: current.externalParty,
          description: `Contract ${current.reference}: ${parsed.data.description}`,
          amount: String(amount),
          supportingRef: current.reference,
          createdById: user.id,
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "expense",
        sourceId: expense.id,
        departmentCode: "MGMT",
        description: `${current.reference} payment claim for ${current.externalParty}`,
        amount,
        requestedById: user.id,
      });
      await tx.externalContractEvent.create({
        data: {
          contractId: current.id,
          actorId: user.id,
          action: "EXPENSE_SUBMITTED",
          description: `Submitted payment claim ${expense.id} for ${amount.toLocaleString("en-TZ")} TZS`,
          newValue: { expenseId: expense.id, amount: String(amount), status: "SUBMITTED" },
        },
      });
      return { expenseId: expense.id };
    });
  } catch {
    return failure(t.management.errors.generic);
  }

  const x = t.management.externalContracts;
  if (outcome === "notFound") return failure(t.management.errors.notFound);
  if (outcome === "notActive") return failure(x.claimNotActive);
  if (outcome === "notClaimable") return failure(x.claimNotClaimable);
  if (outcome === "clearance") return failure(x.clearancePending);
  if (outcome === "date") return failure(x.claimDateOutside);
  if (outcome === "capacity") return failure(x.claimExceedsValue);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.expense_submitted",
    module: "management",
    entityType: "ExternalContract",
    entityId: contractId,
    description: `Submitted contractor payment claim against external contract ${contractId}`,
    newValue: { expenseId: outcome.expenseId, amount: String(amount) },
    ipAddress: await auditContext(),
  });
  revalidatePath("/finance/expenses");
  touch(`/management/external-contracts/${contractId}`);
  redirect(`/management/external-contracts/${contractId}?saved=claim`);
}

export async function setExternalContractStatusAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.edit")) return failure(t.management.errors.notAllowed);
  const id = text(formData, "id");
  const status = text(formData, "status");
  if (!["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED"].includes(status)) return failure(t.management.errors.generic);
  const existing = await prisma.externalContract.findUnique({ where: { id } });
  if (!existing || existing.status === "ARCHIVED") return failure(t.management.errors.notFound);

  const changed = await withSerializable(async (tx) => {
    const current = await tx.externalContract.findUnique({ where: { id } });
    if (!current || current.status === "ARCHIVED") return false;
    if (status === "ACTIVE" && current.valueTzs && Number(current.valueTzs) > 0) {
      const cleared = await requireSourceClearance(tx, "external_contract", id);
      if (!cleared) return "clearance";
    }
    const result = await tx.externalContract.updateMany({
      where: { id, status: { not: "ARCHIVED" } },
      data: { status: status as "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED" },
    });
    if (result.count === 0) return false;
    await tx.externalContractEvent.create({
      data: {
        contractId: id,
        actorId: user.id,
        action: status,
        description: `Marked external contract ${current.reference} as ${status.toLowerCase()}`,
        oldValue: { status: current.status },
        newValue: { status },
      },
    });
    return true;
  });
  if (changed === "clearance") return failure(t.management.externalContracts.clearancePending);
  if (!changed) return failure(t.management.errors.notFound);
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.status_changed",
    module: "management",
    entityType: "ExternalContract",
    entityId: id,
    description: `External contract ${existing.reference}: ${existing.status} → ${status}`,
    oldValue: { status: existing.status },
    newValue: { status },
    ipAddress: await auditContext(),
  });
  touch(`/management/external-contracts/${id}`);
  redirect(`/management/external-contracts/${id}?saved=status`);
}

export async function archiveExternalContractAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.archive")) return failure(t.management.errors.notAllowed);
  const id = text(formData, "id");
  const reason = text(formData, "archiveReason");
  if (reason.length < 3) return { status: "error", fieldErrors: { archiveReason: [t.management.validation.required] } };
  const existing = await prisma.externalContract.findUnique({ where: { id } });
  if (!existing || existing.status === "ARCHIVED") return failure(t.management.errors.notFound);

  const changed = await withSerializable(async (tx) => {
    const current = await tx.externalContract.findUnique({ where: { id } });
    if (!current || current.status === "ARCHIVED") return false;
    const result = await tx.externalContract.updateMany({
      where: { id, status: { not: "ARCHIVED" } },
      data: { status: "ARCHIVED", archivedAt: new Date(), archiveReason: reason },
    });
    if (result.count === 0) return false;
    await tx.externalContractEvent.create({
      data: {
        contractId: id,
        actorId: user.id,
        action: "ARCHIVED",
        description: reason,
        oldValue: { status: current.status },
        newValue: { status: "ARCHIVED", reason },
      },
    });
    return true;
  });
  if (!changed) return failure(t.management.errors.notFound);
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.archived",
    module: "management",
    entityType: "ExternalContract",
    entityId: id,
    description: `Archived external contract ${existing.reference}`,
    oldValue: { status: existing.status },
    newValue: { status: "ARCHIVED", reason },
    ipAddress: await auditContext(),
  });
  touch(`/management/external-contracts/${id}`);
  redirect(`/management/external-contracts/${id}?saved=archived`);
}

export async function uploadExternalContractDocumentAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.external_contracts.documents")) return failure(t.management.errors.notAllowed);
  const id = text(formData, "externalContractId");
  const contract = await prisma.externalContract.findUnique({ where: { id } });
  if (!contract) return failure(t.management.errors.notFound);
  const file = fileFromFormData(formData, "document");
  if (!file) return failure(t.management.documents.fileHint);
  const stored = await storeHrFile(file, t);
  if (!stored.ok || !stored.upload) return failure(stored.ok ? t.management.errors.generic : stored.error);
  const upload = stored.upload;
  const document = await prisma.$transaction(async (tx) => {
    const created = await tx.hrDocument.create({
      data: {
        title: optionalText(formData, "title") ?? file.name,
        ...upload,
        externalContractId: id,
        uploadedById: user.id,
      },
    });
    await tx.externalContractEvent.create({
      data: {
        contractId: id,
        actorId: user.id,
        action: "DOCUMENT_UPLOADED",
        description: upload.fileName,
      },
    });
    return created;
  });
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.external_contract.document_uploaded",
    module: "management",
    entityType: "ExternalContract",
    entityId: id,
    description: `Uploaded ${document.fileName} for external contract ${contract.reference}`,
    ipAddress: await auditContext(),
  });
  touch(`/management/external-contracts/${id}`);
  redirect(`/management/external-contracts/${id}?saved=document`);
}

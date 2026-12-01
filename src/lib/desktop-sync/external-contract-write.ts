import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { serializeRow } from "./models";
import { recordSatisfiesPayload } from "./idempotency";
import { readableSelectFor, resourceDefinition, writableFieldsFor } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) => { ok: true; data: Record<string, unknown> } | { ok: false; code: string; error: string };

const COMMITTED_EXPENSE_STATUSES = ["SUBMITTED", "APPROVED", "PAID"] as const;
const OPERATIONAL_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED"];

/**
 * The local outbox stores whole rows, including server-owned columns. Only
 * writable fields may reach validation, so the server never rejects a desktop
 * payload for carrying `seq`, `createdById`, `createdAt` or `updatedAt`.
 */
function pickWritable(
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
): unknown {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return payload;
  const allowed = new Set(writableFieldsFor(definition));
  return Object.fromEntries(
    Object.entries(payload as Record<string, unknown>).filter(
      ([key, value]) => key === "id" || (allowed.has(key) && value !== undefined),
    ),
  );
}

function rejected(operation: DesktopOperation, code: string, error: string): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function applied(
  operation: DesktopOperation,
  record: Record<string, unknown> | null,
): DesktopOperationResult {
  return { id: operation.id, status: "applied", record };
}

function mapError(operation: DesktopOperation, error: unknown): DesktopOperationResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return rejected(operation, "UNIQUE_VIOLATION", "A contract with the same reference already exists.");
    }
    if (error.code === "P2003") {
      return rejected(operation, "FOREIGN_KEY_VIOLATION", "A related record is missing.");
    }
    if (error.code === "P2025") {
      return rejected(operation, "NOT_FOUND", "The contract no longer exists.");
    }
  }
  console.error("[desktop-sync] external contract write failed", error);
  return { id: operation.id, status: "retry", error: "The server could not apply this change yet" };
}

async function readable(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("ExternalContract");
  if (!definition) return null;
  const row = await prisma.externalContract.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("ExternalContract", row as unknown as Record<string, unknown>) : null;
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (_key, item) => (item instanceof Date ? item.toISOString() : item)),
  ) as Prisma.InputJsonValue;
}

function dateOf(value: unknown): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function duplicateContract(
  title: string,
  reference: string,
  excludeId?: string,
): Promise<{ field: "title" | "reference"; message: string } | null> {
  const referenceMatch = await prisma.externalContract.findFirst({
    where: { reference, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (referenceMatch) {
    return { field: "reference", message: "A contract with this reference already exists." };
  }
  const titleMatch = await prisma.externalContract.findFirst({
    where: { title: { equals: title, mode: "insensitive" }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  if (titleMatch) {
    return { field: "title", message: "A contract with this title already exists." };
  }
  return null;
}

async function committedExpenses(reference: string): Promise<number> {
  const aggregate = await prisma.expense.aggregate({
    where: {
      supportingRef: reference,
      category: "PROFESSIONAL",
      status: { in: [...COMMITTED_EXPENSE_STATUSES] },
    },
    _sum: { amount: true },
  });
  return Number(aggregate._sum.amount ?? 0);
}

async function applyCreate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ExternalContract");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "External contract writes are unavailable.");
  }
  if (!hasPermission(user, "management.external_contracts.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to create external contracts.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "CREATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  const existing = await prisma.externalContract.findUnique({ where: { id: operation.recordId } });
  if (existing) return applied(operation, await readable(user, existing.id));

  const startDate = dateOf(data.startDate);
  const endDate = dateOf(data.endDate);
  if (!startDate) return rejected(operation, "VALIDATION", "Enter a valid start date.");
  if (endDate && endDate.getTime() < startDate.getTime()) {
    return rejected(operation, "VALIDATION", "The end date cannot be before the start date.");
  }
  const duplicate = await duplicateContract(String(data.title), String(data.reference));
  if (duplicate) return rejected(operation, "DUPLICATE_CONTRACT", duplicate.message);

  // A create coalesced with a status change (or an archive) keeps that state.
  const requestedStatus = typeof data.status === "string" ? data.status : "DRAFT";
  const archiving = requestedStatus === "ARCHIVED";
  const archiveReason = typeof data.archiveReason === "string" ? data.archiveReason.trim() : "";
  if (archiving) {
    if (!hasPermission(user, "management.external_contracts.archive")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to archive external contracts.");
    }
    if (archiveReason.length < 3) {
      return rejected(operation, "VALIDATION", "Enter the archive reason.");
    }
  } else if (!OPERATIONAL_STATUSES.includes(requestedStatus)) {
    return rejected(operation, "VALIDATION", "Select a valid contract status.");
  } else if (
    requestedStatus !== "DRAFT" &&
    !hasPermission(user, "management.external_contracts.status")
  ) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to change contract status.");
  }
  const status = archiving ? "ARCHIVED" : requestedStatus;
  if (status === "ACTIVE" && Number(data.valueTzs ?? 0) > 0) {
    return rejected(
      operation,
      "CLEARANCE_REQUIRED",
      "Finance clearance must be granted before a valued contract can be activated.",
    );
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const contract = await tx.externalContract.create({
        data: {
          id: operation.recordId,
          title: String(data.title),
          reference: String(data.reference),
          externalParty: String(data.externalParty),
          contactName: (data.contactName as string | null) ?? null,
          contactPhone: (data.contactPhone as string | null) ?? null,
          contactEmail: (data.contactEmail as string | null) ?? null,
          category: data.category as never,
          contractType: (data.contractType as string | null) ?? null,
          description: (data.description as string | null) ?? null,
          startDate,
          endDate,
          valueTzs: data.valueTzs === null || data.valueTzs === undefined ? null : String(data.valueTzs),
          terms: (data.terms as string | null) ?? null,
          status: status as never,
          archivedAt: archiving ? new Date() : null,
          archiveReason: archiving ? archiveReason : null,
          createdById: user.id,
        },
      });
      await tx.externalContractEvent.create({
        data: {
          contractId: contract.id,
          actorId: user.id,
          action: archiving ? "ARCHIVED" : "CREATED",
          description: archiving
            ? `Created and archived external contract ${contract.reference} (desktop)`
            : `Created external contract ${contract.reference} (desktop)`,
          newValue: jsonValue({ ...data, status }),
        },
      });
      if (Number(contract.valueTzs ?? 0) > 0) {
        await ensureFinanceClearance(tx, {
          sourceType: "external_contract",
          sourceId: contract.id,
          departmentCode: "MGMT",
          description: `External contract ${contract.reference} — ${contract.externalParty}`,
          amount: Number(contract.valueTzs),
          requestedById: user.id,
        });
      }
      return contract;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "hr.external_contract.created",
      module: "management",
      entityType: "ExternalContract",
      entityId: created.id,
      description: `Created external contract ${created.reference} for ${created.externalParty} from desktop synchronization`,
      newValue: jsonValue({ ...data, status }),
    });
    return applied(operation, await readable(user, created.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

async function applyUpdate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ExternalContract");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "External contract writes are unavailable.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "UPDATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = { ...validation.data };

  const existing = await prisma.externalContract.findUnique({ where: { id: operation.recordId } });
  if (!existing) {
    return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  }
  // A retried edit whose change already landed is a duplicate, not a conflict.
  if (recordSatisfiesPayload(existing as unknown as Record<string, unknown>, data)) {
    return applied(operation, await readable(user, existing.id));
  }
  if (operation.baseVersion && existing.updatedAt.toISOString() !== operation.baseVersion) {
    return {
      id: operation.id,
      status: "conflict",
      record: await readable(user, existing.id),
      code: "VERSION_MISMATCH",
      error: "The cloud contract changed after this desktop edited it",
    };
  }
  if (existing.status === "ARCHIVED") {
    return rejected(operation, "ARCHIVED", "Archived contracts cannot be changed.");
  }

  const nextStatus = typeof data.status === "string" ? data.status : undefined;
  const archiveReason =
    typeof data.archiveReason === "string" ? data.archiveReason.trim() : "";
  const archiving = nextStatus === "ARCHIVED";

  if (archiving) {
    if (!hasPermission(user, "management.external_contracts.archive")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to archive external contracts.");
    }
    if (archiveReason.length < 3) {
      return rejected(operation, "VALIDATION", "Enter the archive reason.");
    }
  } else if (!hasPermission(user, "management.external_contracts.edit")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to edit external contracts.");
  }

  if (nextStatus && !archiving && !OPERATIONAL_STATUSES.includes(nextStatus)) {
    return rejected(operation, "VALIDATION", "Select a valid contract status.");
  }

  if (nextStatus && nextStatus !== existing.status && !archiving && nextStatus === "ACTIVE") {
    const value = Number(data.valueTzs ?? existing.valueTzs ?? 0);
    if (value > 0) {
      const cleared = await requireSourceClearance(prisma, "external_contract", existing.id);
      if (!cleared) {
        return rejected(
          operation,
          "CLEARANCE_REQUIRED",
          "Finance clearance must be granted before a valued contract can be activated.",
        );
      }
    }
  }

  const startDate = dateOf(data.startDate ?? existing.startDate);
  const endDate = data.endDate === null ? null : dateOf(data.endDate ?? existing.endDate);
  if (!startDate) return rejected(operation, "VALIDATION", "Enter a valid start date.");
  if (endDate && endDate.getTime() < startDate.getTime()) {
    return rejected(operation, "VALIDATION", "The end date cannot be before the start date.");
  }

  const title = data.title === undefined ? existing.title : String(data.title);
  const reference = data.reference === undefined ? existing.reference : String(data.reference);
  const externalParty =
    data.externalParty === undefined ? existing.externalParty : String(data.externalParty);
  const value = data.valueTzs === undefined ? Number(existing.valueTzs ?? 0) : Number(data.valueTzs ?? 0);

  const duplicate = await duplicateContract(title, reference, existing.id);
  if (duplicate) return rejected(operation, "DUPLICATE_CONTRACT", duplicate.message);

  const committed = await committedExpenses(existing.reference);
  if (committed > 0 && reference !== existing.reference) {
    return rejected(
      operation,
      "REFERENCE_LOCKED",
      "The reference is locked because payment claims are recorded against it.",
    );
  }
  if (committed > 0 && value < committed - 0.005) {
    return rejected(
      operation,
      "VALUE_BELOW_CLAIMS",
      "The contract value cannot be lower than the amount already claimed.",
    );
  }

  const updates: Record<string, unknown> = { ...data };
  delete updates.archivedAt;
  delete updates.archiveReason;
  if (data.startDate !== undefined) updates.startDate = startDate;
  if (data.endDate !== undefined) updates.endDate = endDate;
  if (data.valueTzs !== undefined) updates.valueTzs = data.valueTzs === null ? null : String(data.valueTzs);

  if (archiving) {
    updates.status = "ARCHIVED";
    updates.archivedAt = new Date();
    updates.archiveReason = archiveReason;
  } else {
    delete updates.status;
    const sourceChanged =
      value !== Number(existing.valueTzs ?? 0) ||
      reference !== existing.reference ||
      externalParty !== existing.externalParty;
    if (nextStatus && nextStatus !== existing.status) {
      updates.status = nextStatus;
    } else if (sourceChanged && existing.status === "ACTIVE") {
      // Changing financial details on an active contract returns it to draft,
      // exactly as the website does.
      updates.status = "DRAFT";
    }
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const current = await tx.externalContract.findUnique({ where: { id: existing.id } });
      if (!current || current.status === "ARCHIVED") return "unavailable" as const;
      const updated = await tx.externalContract.update({
        where: { id: existing.id },
        data: updates as Prisma.ExternalContractUpdateInput,
      });
      await tx.externalContractEvent.create({
        data: {
          contractId: updated.id,
          actorId: user.id,
          action: archiving ? "ARCHIVED" : "UPDATED",
          description: archiving
            ? archiveReason
            : `Updated external contract ${updated.reference} (desktop)`,
          oldValue: jsonValue(existing),
          newValue: jsonValue(updates),
        },
      });
      if (!archiving) {
        if (value > 0) {
          await ensureFinanceClearance(tx, {
            sourceType: "external_contract",
            sourceId: updated.id,
            departmentCode: "MGMT",
            description: `External contract ${updated.reference} — ${updated.externalParty}`,
            amount: value,
            requestedById: user.id,
            forceRefresh: data.valueTzs !== undefined || reference !== existing.reference,
          });
        } else {
          const clearance = await tx.financeClearance.findUnique({
            where: { sourceType_sourceId: { sourceType: "external_contract", sourceId: updated.id } },
          });
          if (clearance && Number(clearance.amount) !== 0) {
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
      return "applied" as const;
    });

    if (outcome === "unavailable") {
      return rejected(operation, "ARCHIVED", "Archived contracts cannot be changed.");
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: archiving ? "hr.external_contract.archived" : "hr.external_contract.updated",
      module: "management",
      entityType: "ExternalContract",
      entityId: existing.id,
      description: archiving
        ? `Archived external contract ${existing.reference} from desktop synchronization`
        : `Updated external contract ${existing.reference} from desktop synchronization`,
      oldValue: jsonValue({ status: existing.status }),
      newValue: jsonValue(updates),
    });
    return applied(operation, await readable(user, existing.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

/** Applies the external contract business rules for desktop writes. */
export function applyExternalContractOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  if (operation.type === "DELETE") {
    return Promise.resolve(
      rejected(operation, "DELETE_NOT_SUPPORTED", "External contracts are archived, not deleted."),
    );
  }
  if (operation.type === "CREATE") return applyCreate(user, operation, validate);
  if (operation.type === "UPDATE") return applyUpdate(user, operation, validate);
  return Promise.resolve(rejected(operation, "UNSUPPORTED_OPERATION", "Unsupported operation."));
}

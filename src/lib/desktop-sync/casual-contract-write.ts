import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { serializeRow } from "./models";
import { recordSatisfiesPayload } from "./idempotency";
import { readableSelectFor, resourceDefinition } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) => { ok: true; data: Record<string, unknown> } | { ok: false; code: string; error: string };

function rejected(operation: DesktopOperation, code: string, error: string): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function applied(operation: DesktopOperation, record: Record<string, unknown> | null): DesktopOperationResult {
  return { id: operation.id, status: "applied", record };
}

function mapError(operation: DesktopOperation, error: unknown): DesktopOperationResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return rejected(operation, "UNIQUE_VIOLATION", "A matching record already exists.");
    if (error.code === "P2003") return rejected(operation, "FOREIGN_KEY_VIOLATION", "A related record is missing.");
  }
  console.error("[desktop-sync] HR write failed", error);
  return { id: operation.id, status: "retry", error: "The server could not apply this change yet" };
}

async function readable(user: SessionUser, resource: string, id: string) {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const delegate = (prisma as unknown as Record<string, { findUnique(args: unknown): Promise<Record<string, unknown> | null> }>)[
    `${resource.charAt(0).toLowerCase()}${resource.slice(1)}`
  ];
  if (!delegate) return null;
  const row = await delegate.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow(resource, row) : null;
}

async function applyCasualWorker(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("CasualWorker");
  if (!definition?.write) return rejected(operation, "READ_ONLY_RESOURCE", "Casual worker writes are unavailable.");
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Casual workers are marked inactive, not deleted.");
  }
  if (!hasPermission(user, "management.casual_workers.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage casual workers.");
  }
  const validation = validate(definition, operation.payload, operation.type);
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  try {
    if (operation.type === "CREATE") {
      const existing = await prisma.casualWorker.findUnique({ where: { id: operation.recordId } });
      if (existing) return applied(operation, await readable(user, "CasualWorker", existing.id));
      const departmentId = String(data.departmentId ?? "");
      const department = await prisma.department.findUnique({ where: { id: departmentId } });
      if (!department) return rejected(operation, "VALIDATION", "Select a valid department.");
      const duplicate = await prisma.casualWorker.findFirst({
        where: { fullName: { equals: String(data.fullName ?? ""), mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) return rejected(operation, "DUPLICATE_WORKER", "A casual worker with this name already exists.");
      const created = await prisma.casualWorker.create({
        data: {
          id: operation.recordId,
          fullName: String(data.fullName),
          phone: String(data.phone),
          fromField: (data.fromField as string | null) ?? null,
          relativeContacts: (data.relativeContacts as string | null) ?? null,
          departmentId,
          dailyRate: String(data.dailyRate),
          startDate: data.startDate as Date,
          // A registration and its later "inactive" mark are coalesced into one
          // CREATE while offline, so the requested state is kept.
          status: data.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
          endDate:
            data.status === "INACTIVE"
              ? ((data.endDate as Date | null | undefined) ?? new Date())
              : ((data.endDate as Date | null | undefined) ?? null),
          notes: (data.notes as string | null) ?? null,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "hr.casual.created",
        module: "management",
        entityType: "CasualWorker",
        entityId: created.id,
        description: `Registered casual worker ${created.fullName} from desktop synchronization`,
        newValue: { departmentId: created.departmentId, dailyRate: created.dailyRate.toString() },
      });
      return applied(operation, await readable(user, "CasualWorker", created.id));
    }

    // UPDATE: only the inactive transition is supported from the desktop.
    if (data.status !== "INACTIVE") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only marking a casual worker inactive is supported.");
    }
    const existing = await prisma.casualWorker.findUnique({ where: { id: operation.recordId } });
    if (!existing) return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    // A retried edit whose change already landed is a duplicate, not a conflict.
    if (recordSatisfiesPayload(existing as unknown as Record<string, unknown>, data)) {
      return applied(operation, await readable(user, "CasualWorker", existing.id));
    }
    if (operation.baseVersion && existing.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, "CasualWorker", existing.id),
        code: "VERSION_MISMATCH",
        error: "The cloud record changed after this desktop edited it",
      };
    }
    if (existing.status === "INACTIVE") return applied(operation, await readable(user, "CasualWorker", existing.id));
    const updated = await prisma.casualWorker.update({
      where: { id: existing.id },
      data: { status: "INACTIVE", endDate: existing.endDate ?? new Date() },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "hr.casual.inactive",
      module: "management",
      entityType: "CasualWorker",
      entityId: updated.id,
      description: `Marked casual worker ${updated.fullName} inactive from desktop synchronization`,
      oldValue: { status: existing.status },
      newValue: { status: "INACTIVE" },
    });
    return applied(operation, await readable(user, "CasualWorker", updated.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

async function applyCasualAssignment(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("CasualAssignment");
  if (!definition?.write) return rejected(operation, "READ_ONLY_RESOURCE", "Assignment writes are unavailable.");
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_OPERATION", "Assignments can only be created.");
  }
  if (!hasPermission(user, "management.casual_workers.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record casual assignments.");
  }
  const validation = validate(definition, operation.payload, "CREATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  try {
    const existing = await prisma.casualAssignment.findUnique({ where: { id: operation.recordId } });
    if (existing) return applied(operation, await readable(user, "CasualAssignment", existing.id));
    const worker = await prisma.casualWorker.findUnique({ where: { id: String(data.workerId ?? "") } });
    if (!worker) return rejected(operation, "VALIDATION", "The casual worker could not be found.");
    if (worker.status !== "ACTIVE") {
      return rejected(operation, "INACTIVE_WORKER", "Inactive casual workers cannot receive new assignments.");
    }
    const created = await prisma.casualAssignment.create({
      data: {
        id: operation.recordId,
        workerId: worker.id,
        workDate: data.workDate as Date,
        description: String(data.description),
        days: String(data.days),
        departmentId: worker.departmentId,
      },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "hr.casual.assignment",
      module: "management",
      entityType: "CasualAssignment",
      entityId: created.id,
      description: `Recorded assignment for ${worker.fullName} from desktop synchronization`,
      newValue: { workDate: created.workDate.toISOString(), days: created.days.toString() },
    });
    return applied(operation, await readable(user, "CasualAssignment", created.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

async function applyContract(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("EmploymentContract");
  if (!definition?.write) return rejected(operation, "READ_ONLY_RESOURCE", "Contract writes are unavailable.");
  if (operation.type === "UPDATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Contracts are renewed by creating a new version.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Contracts are terminated or renewed, not deleted.");
  }
  if (
    !hasPermission(user, "management.contracts.create") &&
    !hasPermission(user, "management.contracts.renew")
  ) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to create contracts.");
  }
  const validation = validate(definition, operation.payload, "CREATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  try {
    const existing = await prisma.employmentContract.findUnique({ where: { id: operation.recordId } });
    if (existing) return applied(operation, await readable(user, "EmploymentContract", existing.id));

    const employee = await prisma.employee.findUnique({ where: { id: String(data.employeeId ?? "") } });
    if (!employee) return rejected(operation, "VALIDATION", "The employee could not be found.");
    if (employee.status !== "ACTIVE") {
      return rejected(operation, "INACTIVE_EMPLOYEE", "Contracts can only be created for active employees.");
    }
    const startDate = data.startDate as Date;
    const endDate = (data.endDate as Date | null) ?? null;
    if (endDate && endDate.getTime() < startDate.getTime()) {
      return rejected(operation, "VALIDATION", "The end date cannot be before the start date.");
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.employmentContract.updateMany({
        where: { employeeId: employee.id, status: "ACTIVE" },
        data: { status: "RENEWED" },
      });
      const latest = await tx.employmentContract.findFirst({
        where: { employeeId: employee.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const created = await tx.employmentContract.create({
        data: {
          id: operation.recordId,
          employeeId: employee.id,
          version: (latest?.version ?? 0) + 1,
          startDate,
          endDate,
          status: "ACTIVE",
          notes: (data.notes as string | null) ?? null,
        },
      });
      await tx.employmentEvent.create({
        data: {
          employeeId: employee.id,
          type: created.version > 1 ? "CONTRACT_RENEWED" : "CONTRACT_STARTED",
          summary: `Contract version ${created.version} (desktop)`,
          effectiveDate: startDate,
        },
      });
      return created;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "hr.contract.created",
      module: "management",
      entityType: "EmploymentContract",
      entityId: result.id,
      description: `Created contract v${result.version} for ${employee.fullName} from desktop synchronization`,
      newValue: {
        employeeId: employee.id,
        startDate: result.startDate.toISOString(),
        endDate: result.endDate?.toISOString() ?? null,
      },
    });
    return applied(operation, await readable(user, "EmploymentContract", result.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

/** Applies the HR-specific write rules for casual workers and contracts. */
export function applyCasualContractOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  if (operation.resource === "CasualWorker") return applyCasualWorker(user, operation, validate);
  if (operation.resource === "CasualAssignment") return applyCasualAssignment(user, operation, validate);
  if (operation.resource === "EmploymentContract") return applyContract(user, operation, validate);
  return Promise.resolve(rejected(operation, "UNKNOWN_RESOURCE", "Unknown resource"));
}

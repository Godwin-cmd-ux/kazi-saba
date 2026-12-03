import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { elutionHours, elutionJobDate } from "@/lib/engineering/format";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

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

function optionalText(value: unknown): string | null {
  const trimmed = text(value);
  return trimmed.length > 0 ? trimmed : null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function readable(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("ElutionJob");
  if (!definition) return null;
  const row = await prisma.elutionJob.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("ElutionJob", row as unknown as Record<string, unknown>) : null;
}

/**
 * Elution jobs from the desktop keep the website's rules: the job date and
 * total hours are derived from the shift window on the server, the machine must
 * exist, the responsible employee must be active, and an estimate can only be
 * verified once.
 */
export async function applyElutionOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ElutionJob");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Elution writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "engineering")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to record elution jobs.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Elution jobs are not deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "engineering.elution.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to record elution jobs.");
      }
      const existing = await prisma.elutionJob.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const startedAt = toDate(payload.startedAt);
      const endedAt = toDate(payload.endedAt);
      if (!startedAt || !endedAt) {
        return rejected(operation, "VALIDATION", "Enter the start and end of the elution shift.");
      }
      if (endedAt.getTime() <= startedAt.getTime()) {
        return rejected(operation, "VALIDATION", "The end time must be after the start time.");
      }

      const customerName = text(payload.customerName);
      if (customerName.length < 2 || customerName.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the customer name.");
      }
      const estimatedProduct = toNumber(payload.estimatedProduct);
      if (estimatedProduct === null || estimatedProduct <= 0 || estimatedProduct > 1_000_000) {
        return rejected(operation, "VALIDATION", "Enter a valid estimated output.");
      }
      const machineId = text(payload.machineId);
      const machine = await prisma.machine.findUnique({
        where: { id: machineId },
        select: { id: true, code: true },
      });
      if (!machine) return rejected(operation, "VALIDATION", "Select a valid machine.");

      const responsibleEmployeeId = text(payload.responsibleEmployeeId);
      const responsible = await prisma.employee.findUnique({
        where: { id: responsibleEmployeeId },
        select: { id: true, status: true },
      });
      if (!responsible || responsible.status !== "ACTIVE") {
        return rejected(operation, "VALIDATION", "Select an active responsible employee.");
      }

      const job = await prisma.elutionJob.create({
        data: {
          id: operation.recordId,
          jobDate: elutionJobDate(startedAt),
          startedAt,
          endedAt,
          totalHours: String(elutionHours(startedAt, endedAt)),
          responsibleEmployeeId: responsible.id,
          customerName,
          customerContact: optionalText(payload.customerContact),
          machineId: machine.id,
          estimatedProduct: String(estimatedProduct),
          notes: optionalText(payload.notes),
          createdById: user.id,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "engineering.elution.create",
        module: "engineering",
        entityType: "ElutionJob",
        entityId: job.id,
        description: `Recorded elution job for ${job.customerName} on ${machine.code} from desktop synchronization (estimate only)`,
        newValue: {
          machine: machine.code,
          estimatedProduct: String(job.estimatedProduct),
          startedAt: startedAt.toISOString(),
          endedAt: endedAt.toISOString(),
          totalHours: String(job.totalHours),
          responsibleEmployeeId: responsible.id,
        },
      });
      return { id: operation.id, status: "applied", record: await readable(user, job.id) };
    }

    // UPDATE: verifying the actual output.
    if (!hasPermission(user, "engineering.elution.verify")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to verify elution output.");
    }
    const job = await prisma.elutionJob.findUnique({ where: { id: operation.recordId } });
    if (!job) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "VERIFIED") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only the elution verification can be changed.");
    }
    const actual = toNumber(payload.actualVerifiedOutput);
    if (actual === null || actual <= 0 || actual > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a valid verified output.");
    }
    const verificationNote = optionalText(payload.verificationNote);
    if (verificationNote && verificationNote.length > 1000) {
      return rejected(operation, "VALIDATION", "The verification note is too long.");
    }

    // A retried verification whose result already landed is a duplicate.
    if (job.status === "VERIFIED" && Number(job.actualVerifiedOutput) === actual) {
      return { id: operation.id, status: "duplicate", record: await readable(user, job.id) };
    }
    if (job.status !== "ESTIMATED") {
      return rejected(operation, "ALREADY_VERIFIED", "This elution job has already been verified.");
    }
    if (operation.baseVersion && job.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, job.id),
        code: "VERSION_MISMATCH",
        error: "The cloud elution job changed after this desktop edited it",
      };
    }

    const updated = await prisma.elutionJob.update({
      where: { id: job.id },
      data: {
        actualVerifiedOutput: String(actual),
        verificationNote,
        status: "VERIFIED",
        verifiedAt: new Date(),
        verifiedById: user.id,
      },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "engineering.elution.verify",
      module: "engineering",
      entityType: "ElutionJob",
      entityId: job.id,
      description: `Verified elution output for ${job.customerName} from desktop synchronization`,
      oldValue: { estimatedProduct: String(job.estimatedProduct) },
      newValue: { actualVerifiedOutput: String(updated.actualVerifiedOutput) },
    });
    return { id: operation.id, status: "applied", record: await readable(user, updated.id) };
  } catch (error) {
    console.error("[desktop-sync] elution operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this elution change yet",
    };
  }
}

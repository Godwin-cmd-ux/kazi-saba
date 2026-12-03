import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { recordSatisfiesPayload } from "./idempotency";
import { serializeRow } from "./models";
import { pickWritable } from "./payload";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) => { ok: true; data: Record<string, unknown> } | { ok: false; code: string; error: string };

const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/;
const MACHINE_STATUSES = [
  "OPERATIONAL",
  "UNDER_MAINTENANCE",
  "OUT_OF_SERVICE",
  "RETIRED",
] as const;

function rejected(
  operation: DesktopOperation,
  code: string,
  error: string,
): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

async function readable(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("Machine");
  if (!definition) return null;
  const row = await prisma.machine.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow("Machine", row as unknown as Record<string, unknown>) : null;
}

/**
 * Machinery writes from the desktop follow the register's rules: a unique
 * 3–20 character code, a unique machine name, and status-only changes after
 * registration (the website has no general machine editor).
 */
export async function applyMachineOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Machine");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Machine writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "engineering")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage machinery.");
  }
  if (!hasPermission(user, "engineering.machinery.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage machinery.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Machines are retired, not deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      const existing = await prisma.machine.findUnique({ where: { id: operation.recordId } });
      // Idempotent create: a retried operation acknowledges the same record.
      if (existing) {
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, existing.id),
        };
      }

      const validation = validate(definition, pickWritable(definition, operation.payload), "CREATE");
      if (!validation.ok) return rejected(operation, validation.code, validation.error);
      const data = validation.data;

      const code = String(data.code ?? "").trim().toUpperCase();
      if (!CODE_PATTERN.test(code)) {
        return rejected(operation, "VALIDATION", "Use 3–20 capital letters, digits or dashes for the code.");
      }
      const name = String(data.name ?? "").trim();
      if (name.length < 3) return rejected(operation, "VALIDATION", "Enter the machine name.");

      const duplicateCode = await prisma.machine.findUnique({ where: { code }, select: { id: true } });
      if (duplicateCode) {
        return rejected(operation, "CODE_TAKEN", "A machine with this code already exists.");
      }
      const duplicateName = await prisma.machine.findFirst({
        where: { name: { equals: name, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicateName) {
        return rejected(operation, "DUPLICATE_MACHINE", "A machine with this name already exists.");
      }

      const created = await prisma.machine.create({
        data: {
          id: operation.recordId,
          code,
          name,
          category: data.category as never,
          status: data.status as never,
          location: (data.location as string | null | undefined) ?? null,
          commissionedAt: data.commissionedAt instanceof Date ? data.commissionedAt : null,
          notes: (data.notes as string | null | undefined) ?? null,
          createdById: user.id,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "engineering.machine.create",
        module: "engineering",
        entityType: "Machine",
        entityId: created.id,
        description: `Registered machine ${created.code} · ${created.name} from desktop synchronization`,
        newValue: {
          code: created.code,
          name: created.name,
          category: created.category,
          status: created.status,
        },
      });
      return { id: operation.id, status: "applied", record: await readable(user, created.id) };
    }

    // UPDATE: registration fields are fixed; only the status may change.
    const existing = await prisma.machine.findUnique({ where: { id: operation.recordId } });
    if (!existing) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const extraFields = Object.keys(payload).filter((key) => key !== "status" && key !== "id");
    if (extraFields.length > 0) {
      return rejected(
        operation,
        "UNSUPPORTED_UPDATE",
        "Only the machine status can be changed from the desktop.",
      );
    }
    const status = String(payload.status ?? "");
    if (!(MACHINE_STATUSES as readonly string[]).includes(status)) {
      return rejected(operation, "VALIDATION", "Select a valid machine status.");
    }

    // A retried status change whose result already landed is a duplicate.
    if (recordSatisfiesPayload(existing as unknown as Record<string, unknown>, payload)) {
      return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
    }

    if (operation.baseVersion && existing.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, existing.id),
        code: "VERSION_MISMATCH",
        error: "The cloud machine changed after this desktop edited it",
      };
    }

    const updated = await prisma.machine.update({
      where: { id: existing.id },
      data: { status: status as (typeof MACHINE_STATUSES)[number] },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "engineering.machine.status",
      module: "engineering",
      entityType: "Machine",
      entityId: updated.id,
      description: `Machine ${updated.code} status changed to ${status} from desktop synchronization`,
      oldValue: { status: existing.status },
      newValue: { status: updated.status },
    });
    return { id: operation.id, status: "applied", record: await readable(user, updated.id) };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] machine operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this machine change yet",
    };
  }
}

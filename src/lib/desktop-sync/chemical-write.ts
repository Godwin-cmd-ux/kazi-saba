import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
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

const CODE_PATTERN = /^[A-Z0-9-]{2,20}$/;
const UNITS = ["KG", "G", "L", "ML", "UNIT"] as const;

function rejected(
  operation: DesktopOperation,
  code: string,
  error: string,
): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function optionalText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

async function readable(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("Chemical");
  if (!definition) return null;
  const row = await prisma.chemical.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("Chemical", row as unknown as Record<string, unknown>) : null;
}

/**
 * Chemical register writes from the desktop follow the website's form rules:
 * a unique 2–20 character code, a unique chemical name, a base unit from the
 * fixed list, an optional reorder point and an existing default location.
 * The register is created once — the website exposes no editor or delete — so
 * later edits are refused rather than silently accepted.
 */
export async function applyChemicalOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Chemical");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Chemical writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "chemicals")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical store.");
  }
  if (!hasPermission(user, "chemical.chemicals.manage")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage the chemical register.");
  }
  if (operation.type === "UPDATE") {
    return rejected(
      operation,
      "UPDATE_NOT_SUPPORTED",
      "A registered chemical is not edited from the desktop; the website has no chemical editor.",
    );
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Chemicals are deactivated, not deleted.");
  }

  try {
    const existing = await prisma.chemical.findUnique({ where: { id: operation.recordId } });
    // Idempotent create: a retried operation acknowledges the same record.
    if (existing) {
      return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
    }

    const validation = validate(
      definition,
      pickWritable(definition, operation.payload),
      "CREATE",
    );
    if (!validation.ok) return rejected(operation, validation.code, validation.error);
    const data = validation.data;

    const code = String(data.code ?? "").trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) {
      return rejected(
        operation,
        "VALIDATION",
        "Use 2–20 capital letters, digits or dashes for the code.",
      );
    }
    const name = String(data.name ?? "").trim();
    if (name.length < 3 || name.length > 120) {
      return rejected(operation, "VALIDATION", "Enter a chemical name of 3–120 characters.");
    }
    const baseUnit = String(data.baseUnit ?? "KG");
    if (!(UNITS as readonly string[]).includes(baseUnit)) {
      return rejected(operation, "VALIDATION", "Select a valid base unit.");
    }
    if (data.reorderLevel !== undefined && data.reorderLevel !== null) {
      const reorder = Number(data.reorderLevel);
      if (!Number.isFinite(reorder) || reorder < 0 || reorder > 1_000_000) {
        return rejected(operation, "VALIDATION", "Enter a valid reorder level.");
      }
    }
    const gclaPermitExpiry = data.gclaPermitExpiry instanceof Date ? data.gclaPermitExpiry : null;
    const defaultLocationId = optionalText(data.defaultLocationId, 64);
    if (defaultLocationId) {
      const location = await prisma.location.findUnique({
        where: { id: defaultLocationId },
        select: { id: true },
      });
      if (!location) {
        return rejected(operation, "VALIDATION", "Select a valid default location.");
      }
    }

    const duplicateCode = await prisma.chemical.findUnique({
      where: { code },
      select: { id: true },
    });
    if (duplicateCode) {
      return rejected(operation, "VALIDATION", "A chemical with this code already exists.");
    }
    const duplicateName = await prisma.chemical.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicateName) {
      return rejected(operation, "VALIDATION", "A chemical with this name already exists.");
    }

    const chemical = await prisma.chemical.create({
      data: {
        id: operation.recordId,
        code,
        name,
        casNumber: optionalText(data.casNumber, 40),
        hazardClass: optionalText(data.hazardClass, 60),
        baseUnit: baseUnit as (typeof UNITS)[number],
        reorderLevel:
          data.reorderLevel === undefined || data.reorderLevel === null
            ? null
            : String(Number(data.reorderLevel)),
        gclaRegistration: optionalText(data.gclaRegistration, 60),
        gclaPermitExpiry,
        sdsVersion: optionalText(data.sdsVersion, 40),
        defaultLocationId,
        notes: optionalText(data.notes, 2000),
        isActive: typeof data.isActive === "boolean" ? data.isActive : true,
        createdById: user.id,
      },
      select: { id: true },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "chemicals.chemical.create",
      module: "chemical.chemicals",
      entityType: "Chemical",
      entityId: chemical.id,
      description: `Registered chemical ${code} · ${name} from desktop synchronization`,
      newValue: { code, name, baseUnit, gclaRegistration: optionalText(data.gclaRegistration, 60) },
    });

    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, chemical.id),
    };
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) return rejected(operation, deterministic.code, deterministic.error);
    console.error("[desktop-sync] chemical operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this operation yet",
    };
  }
}

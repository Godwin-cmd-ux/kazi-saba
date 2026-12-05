import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const SHIFTS = ["DAY", "NIGHT"] as const;
const SAFETY_TYPES = ["ROUTINE", "HAZARD", "INCIDENT"] as const;
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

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

function dateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

async function readable(
  user: SessionUser,
  resource: "ProductionReport" | "SafetyInspection",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const model = resource === "ProductionReport" ? prisma.productionReport : prisma.safetyInspection;
  const row = await (model as unknown as {
    findUnique(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  }).findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow(resource, row) : null;
}

/**
 * Daily production reports: the website only ever creates them, with a positive
 * tonnage and gold output, an optional machine and a shift. Nothing here can be
 * edited or deleted afterwards.
 */
export async function applyProductionOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("ProductionReport");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Production writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "engineering")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to submit production reports.");
  }
  if (!hasPermission(user, "engineering.production.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to submit production reports.");
  }
  if (operation.type !== "CREATE") {
    return rejected(operation, "UNSUPPORTED_UPDATE", "Production reports cannot be changed once submitted.");
  }

  try {
    const existing = await prisma.productionReport.findUnique({ where: { id: operation.recordId } });
    if (existing) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "ProductionReport", existing.id),
      };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    const reportDate = toDate(payload.reportDate);
    if (!reportDate) return rejected(operation, "VALIDATION", "Select the report date.");
    if (dateOnly(reportDate).getTime() > dateOnly(new Date()).getTime()) {
      return rejected(operation, "VALIDATION", "The report date cannot be in the future.");
    }

    const shift = text(payload.shift).toUpperCase() || "DAY";
    if (!(SHIFTS as readonly string[]).includes(shift)) {
      return rejected(operation, "VALIDATION", "Select a valid shift.");
    }

    const tonsMilled = toNumber(payload.tonsMilled);
    if (tonsMilled === null || tonsMilled <= 0 || tonsMilled > 100_000) {
      return rejected(operation, "VALIDATION", "Enter a valid tonnage milled.");
    }
    const goldProduced = toNumber(payload.goldProduced);
    if (goldProduced === null || goldProduced <= 0 || goldProduced > 1_000_000) {
      return rejected(operation, "VALIDATION", "Enter a valid gold output.");
    }
    const headGrade = toNumber(payload.headGrade) ?? 0;
    if (headGrade < 0 || headGrade > 10_000) {
      return rejected(operation, "VALIDATION", "Enter a valid head grade.");
    }
    const recoveryPct = toNumber(payload.recoveryPct) ?? 0;
    if (recoveryPct < 0 || recoveryPct > 100) {
      return rejected(operation, "VALIDATION", "Enter a valid recovery percentage.");
    }
    const tailingsGrade = toNumber(payload.tailingsGrade);
    if (tailingsGrade !== null && (tailingsGrade < 0 || tailingsGrade > 10_000)) {
      return rejected(operation, "VALIDATION", "Enter a valid tailings grade.");
    }

    const machineId = text(payload.machineId);
    if (machineId) {
      const machine = await prisma.machine.findUnique({
        where: { id: machineId },
        select: { id: true },
      });
      if (!machine) return rejected(operation, "VALIDATION", "Select a valid machine.");
    }

    const report = await prisma.productionReport.create({
      data: {
        id: operation.recordId,
        reportDate: dateOnly(reportDate),
        shift: shift as never,
        machineId: machineId || null,
        tonsMilled: String(tonsMilled),
        headGrade: String(headGrade),
        recoveryPct: String(recoveryPct),
        goldProduced: String(goldProduced),
        tailingsGrade: tailingsGrade === null ? null : String(tailingsGrade),
        notes: optionalText(payload.notes, 2_000),
        createdById: user.id,
      },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "engineering.production.create",
      module: "engineering",
      entityType: "ProductionReport",
      entityId: report.id,
      description: `Production report submitted from desktop synchronization: ${tonsMilled} t milled, ${goldProduced} g produced`,
      newValue: {
        tonsMilled: String(report.tonsMilled),
        recoveryPct: String(report.recoveryPct),
        headGrade: String(report.headGrade),
        goldProduced: String(report.goldProduced),
      },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "ProductionReport", report.id),
    };
  } catch (error) {
    console.error("[desktop-sync] production operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not record this production report yet",
    };
  }
}

/**
 * Safety inspections are logged once with an OPEN status and can later be
 * closed; the close note is appended to the corrective action exactly as the
 * website does it.
 */
export async function applySafetyOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("SafetyInspection");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Safety writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "engineering")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage safety inspections.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Safety inspections are closed, not deleted.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "engineering.safety.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to log safety inspections.");
      }
      const existing = await prisma.safetyInspection.findUnique({
        where: { id: operation.recordId },
      });
      if (existing) {
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, "SafetyInspection", existing.id),
        };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const inspectionDate = toDate(payload.inspectionDate);
      if (!inspectionDate) return rejected(operation, "VALIDATION", "Select the inspection date.");
      if (dateOnly(inspectionDate).getTime() > dateOnly(new Date()).getTime()) {
        return rejected(operation, "VALIDATION", "The inspection date cannot be in the future.");
      }
      const area = text(payload.area);
      if (area.length < 3 || area.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the inspection area.");
      }
      const inspectionType = text(payload.inspectionType).toUpperCase() || "ROUTINE";
      if (!(SAFETY_TYPES as readonly string[]).includes(inspectionType)) {
        return rejected(operation, "VALIDATION", "Select a valid inspection type.");
      }
      const riskLevel = text(payload.riskLevel).toUpperCase() || "LOW";
      if (!(RISK_LEVELS as readonly string[]).includes(riskLevel)) {
        return rejected(operation, "VALIDATION", "Select a valid risk level.");
      }
      const findings = text(payload.findings);
      if (findings.length < 3 || findings.length > 4_000) {
        return rejected(operation, "VALIDATION", "Describe the findings.");
      }
      const correctiveAction = optionalText(payload.correctiveAction, 4_000);
      const machineId = text(payload.machineId);
      if (machineId) {
        const machine = await prisma.machine.findUnique({
          where: { id: machineId },
          select: { id: true },
        });
        if (!machine) return rejected(operation, "VALIDATION", "Select a valid machine.");
      }

      const inspection = await prisma.safetyInspection.create({
        data: {
          id: operation.recordId,
          inspectionDate: dateOnly(inspectionDate),
          machineId: machineId || null,
          area,
          inspectionType: inspectionType as never,
          riskLevel: riskLevel as never,
          findings,
          correctiveAction,
          status: "OPEN",
          createdById: user.id,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "engineering.safety.create",
        module: "engineering",
        entityType: "SafetyInspection",
        entityId: inspection.id,
        description: `Safety inspection logged for ${inspection.area} (${inspection.riskLevel}) from desktop synchronization`,
        newValue: {
          area: inspection.area,
          riskLevel: inspection.riskLevel,
          type: inspection.inspectionType,
        },
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "SafetyInspection", inspection.id),
      };
    }

    // UPDATE: closing an inspection.
    if (!hasPermission(user, "engineering.safety.close")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to close safety inspections.");
    }
    const inspection = await prisma.safetyInspection.findUnique({
      where: { id: operation.recordId },
    });
    if (!inspection) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }

    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "CLOSED") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only closing a safety inspection is supported.");
    }
    if (inspection.status === "CLOSED") {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, "SafetyInspection", inspection.id),
      };
    }
    if (operation.baseVersion && inspection.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, "SafetyInspection", inspection.id),
        code: "VERSION_MISMATCH",
        error: "The cloud inspection changed after this desktop edited it",
      };
    }

    const closeNote = optionalText(payload.closeNote, 4_000);
    // Desktop builds before this one sent only the merged corrective action, so
    // falling back to it keeps their close note instead of dropping it here.
    const mergedCorrectiveAction = optionalText(payload.correctiveAction, 4_000);
    const updated = await prisma.safetyInspection.update({
      where: { id: inspection.id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        closedById: user.id,
        correctiveAction: closeNote
          ? `${inspection.correctiveAction ? `${inspection.correctiveAction}\n` : ""}${closeNote}`
          : (mergedCorrectiveAction ?? inspection.correctiveAction),
      },
    });
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "engineering.safety.close",
      module: "engineering",
      entityType: "SafetyInspection",
      entityId: inspection.id,
      description: `Closed safety inspection for ${inspection.area} from desktop synchronization`,
      oldValue: { status: inspection.status },
      newValue: { status: updated.status, closeNote },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "SafetyInspection", updated.id),
    };
  } catch (error) {
    console.error("[desktop-sync] safety operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this safety change yet",
    };
  }
}

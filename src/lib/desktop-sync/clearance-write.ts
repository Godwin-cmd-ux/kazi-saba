import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import {
  applyClearedSource,
  applyRejectedSource,
  ClearanceSourceError,
} from "@/lib/finance/clearance-workflows";
import { withSerializable } from "@/lib/finance/ledger";
import { serializeRow } from "./models";
import { deterministicWriteFailure } from "./write-errors";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const KNOWN_SOURCES = [
  "finance_sale",
  "sale_payment",
  "debt_transaction",
  "expense",
  "salary_advance",
  "payroll_run",
  "chemical_sale",
  "gold_purchase",
  "gold_sale",
  "purchase_order",
  "supplier_invoice",
  "external_contract",
] as const;

/** The desktop id for a claim's clearance is derived from its source record. */
export function clearanceIdForSource(sourceId: string): string {
  return `fc-${sourceId}`;
}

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

async function readable(
  user: SessionUser,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("FinanceClearance");
  if (!definition) return null;
  const row = await prisma.financeClearance.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("FinanceClearance", row) : null;
}

type Decision = "CLEARED" | "REJECTED";

/**
 * Applies one Finance decision exactly as the clearance screen does: the
 * maker-checker rule, the single-decision rule, the mandatory rejection note,
 * the clearance event, and the source transition (including the ledger and
 * stock effects) all run inside one serializable transaction.
 */
async function decide(
  user: SessionUser,
  operation: DesktopOperation,
  clearanceId: string,
  decision: Decision,
  note: string | null,
): Promise<DesktopOperationResult> {
  if (!hasDepartmentAccess(user, "finance") || !hasPermission(user, "finance.clearance.act")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to decide clearances.");
  }
  const clearance = await prisma.financeClearance.findUnique({ where: { id: clearanceId } });
  if (!clearance) {
    return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  }
  if (clearance.status !== "PENDING") {
    if (clearance.status === decision) {
      return {
        id: operation.id,
        status: "duplicate",
        record: await readable(user, clearance.id),
      };
    }
    return rejected(operation, "ALREADY_DECIDED", "This claim has already been decided.");
  }
  if (clearance.requestedById === user.id && !canBypassMakerChecker(user)) {
    return rejected(operation, "SELF_DECISION", "You cannot decide a claim you raised yourself.");
  }
  if (operation.baseVersion && clearance.updatedAt.toISOString() !== operation.baseVersion) {
    return {
      id: operation.id,
      status: "conflict",
      record: await readable(user, clearance.id),
      code: "VERSION_MISMATCH",
      error: "The cloud claim changed after this desktop opened it",
    };
  }

  try {
    await withSerializable(async (tx) => {
      const current = await tx.financeClearance.findUnique({ where: { id: clearance.id } });
      if (!current || current.status !== "PENDING") {
        throw new ClearanceWorkflowError("This claim has already been decided.");
      }
      if (current.requestedById === user.id && !canBypassMakerChecker(user)) {
        throw new ClearanceWorkflowError("You cannot decide a claim you raised yourself.");
      }
      const updated = await tx.financeClearance.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: {
          status: decision,
          decidedById: user.id,
          decidedAt: new Date(),
          decisionNote: note,
        },
      });
      if (updated.count === 0) {
        throw new ClearanceWorkflowError("This claim has already been decided.");
      }
      await tx.financeClearanceEvent.create({
        data: {
          clearanceId: current.id,
          actorId: user.id,
          action: decision,
          note,
        },
      });
      if (decision === "CLEARED") {
        await applyClearedSource(tx, current.sourceType, current.sourceId, user.id);
      } else {
        await applyRejectedSource(tx, current.sourceType, current.sourceId, user.id, note ?? undefined);
      }
    });
  } catch (error) {
    if (error instanceof ClearanceSourceError) {
      return rejected(
        operation,
        "CLEARANCE_SOURCE",
        "The source record is not ready for this decision.",
      );
    }
    if (error instanceof ClearanceWorkflowError) {
      return rejected(operation, "ALREADY_DECIDED", error.message);
    }
    throw error;
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `finance.clearance.${decision.toLowerCase()}`,
    module: "finance",
    entityType: "FinanceClearance",
    entityId: clearance.id,
    description: `${decision === "CLEARED" ? "Cleared" : "Rejected"} ${clearance.description} from desktop synchronization`,
    newValue: { status: decision, amount: String(clearance.amount) },
  });
  return { id: operation.id, status: "applied", record: await readable(user, clearance.id) };
}

class ClearanceWorkflowError extends Error {}

/**
 * Claims raised on the desktop arrive here as their own CREATE (the claim's
 * clearance is created by the source handler when the source record syncs), and
 * Finance decisions arrive as an UPDATE. A CREATE that already carries a
 * decision is coalesced by the outbox, so it is decided here too.
 */
export async function applyClearanceOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("FinanceClearance");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Clearance writes are unavailable.");
  }
  // Raising a claim is not a Finance action (any department's claim arrives
  // here); deciding one is, and that gate sits in `decide`.
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Clearance decisions are kept, not deleted.");
  }

  const payload = (operation.payload ?? {}) as Record<string, unknown>;
  const decisionValue = text(payload.status).toUpperCase();

  try {
    if (operation.type === "CREATE") {
      const id = operation.recordId;
      const byId = await prisma.financeClearance.findUnique({ where: { id } });
      if (byId) {
        if (decisionValue === "CLEARED" || decisionValue === "REJECTED") {
          return await decide(user, operation, byId.id, decisionValue, optionalText(payload.decisionNote, 500));
        }
        return { id: operation.id, status: "duplicate", record: await readable(user, byId.id) };
      }

      const sourceType = text(payload.sourceType);
      if (!(KNOWN_SOURCES as readonly string[]).includes(sourceType)) {
        return rejected(operation, "VALIDATION", "Unknown clearance source.");
      }
      const sourceId = text(payload.sourceId);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(sourceId)) {
        return rejected(operation, "INVALID_ID", "Invalid source record id");
      }
      const amount = Number(payload.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return rejected(operation, "VALIDATION", "Enter a valid amount.");
      }
      const description = text(payload.description);
      if (description.length < 3 || description.length > 300) {
        return rejected(operation, "VALIDATION", "Describe the claim.");
      }

      // The source handler normally created this claim already; a retried
      // create for the same source is acknowledged rather than duplicated.
      const existingForSource = await prisma.financeClearance.findUnique({
        where: { sourceType_sourceId: { sourceType, sourceId } },
      });
      if (existingForSource) {
        if (decisionValue === "CLEARED" || decisionValue === "REJECTED") {
          return await decide(
            user,
            operation,
            existingForSource.id,
            decisionValue,
            optionalText(payload.decisionNote, 500),
          );
        }
        return {
          id: operation.id,
          status: "duplicate",
          record: await readable(user, existingForSource.id),
        };
      }

      if (!hasPermission(user, "finance.clearance.view")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to raise clearance requests.");
      }
      const created = await ensureFinanceClearance(prisma, {
        id,
        sourceType,
        sourceId,
        departmentCode: text(payload.departmentCode) || "FIN",
        description,
        amount,
        // The requester is the signed-in desktop user: a client-supplied id
        // would let a Finance officer raise a claim in someone else's name and
        // then clear it, defeating the maker-checker rule.
        requestedById: user.id,
      });
      if (decisionValue === "CLEARED" || decisionValue === "REJECTED") {
        return await decide(user, operation, created.id, decisionValue, optionalText(payload.decisionNote, 500));
      }
      return { id: operation.id, status: "applied", record: await readable(user, created.id) };
    }

    // UPDATE: a Finance decision.
    if (!hasPermission(user, "finance.clearance.act")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to decide clearances.");
    }
    if (decisionValue !== "CLEARED" && decisionValue !== "REJECTED") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only clearing or rejecting a claim is supported.");
    }
    const note = optionalText(payload.decisionNote, 500);
    if (decisionValue === "REJECTED" && !note) {
      return rejected(operation, "VALIDATION", "A rejection note is required.");
    }
    return await decide(user, operation, operation.recordId, decisionValue, note);
  } catch (error) {
    const deterministic = deterministicWriteFailure(error);
    if (deterministic) {
      return { id: operation.id, status: "rejected", ...deterministic };
    }
    console.error("[desktop-sync] clearance operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this clearance decision yet",
    };
  }
}

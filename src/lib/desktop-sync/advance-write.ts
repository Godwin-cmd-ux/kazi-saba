import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance, requireSourceClearance } from "@/lib/finance/clearance";
import { postLedgerEntry, withSerializable } from "@/lib/finance/ledger";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

class AdvanceWorkflowError extends Error {}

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

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateOnly(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

async function readable(
  user: SessionUser,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("SalaryAdvance");
  if (!definition) return null;
  const row = await prisma.salaryAdvance.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("SalaryAdvance", row) : null;
}

/**
 * Salary advances are requested once and later paid. Approval is not a desktop
 * action: Finance clears the advance through the clearance queue, which is what
 * moves it to APPROVED. A payment therefore needs an APPROVED advance whose
 * clearance is CLEARED, and it books the outflow in the finance ledger — the
 * same two steps the salary-advance screen performs.
 */
export async function applySalaryAdvanceOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("SalaryAdvance");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Salary advance writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage salary advances.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Salary advances are not deleted from the desktop.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "finance.salary_advances.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to request salary advances.");
      }
      const existing = await prisma.salaryAdvance.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const employeeId = text(payload.employeeId);
      const amount = toNumber(payload.amount);
      const recoveryMonths = toNumber(payload.recoveryMonths);
      const requestDate = toDate(payload.requestDate);
      if (!employeeId) return rejected(operation, "VALIDATION", "Select the employee.");
      if (amount === null || amount <= 0 || amount > 1_000_000_000) {
        return rejected(operation, "VALIDATION", "Enter a valid amount.");
      }
      const rounded = roundMoney(amount);
      if (rounded < 0.01) return rejected(operation, "VALIDATION", "Enter a valid amount.");
      if (recoveryMonths === null || !Number.isInteger(recoveryMonths) || recoveryMonths < 1 || recoveryMonths > 24) {
        return rejected(operation, "VALIDATION", "Recovery months must be between 1 and 24.");
      }
      if (!requestDate) return rejected(operation, "VALIDATION", "Select the request date.");

      const employee = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { id: true, fullName: true, status: true },
      });
      if (!employee || employee.status !== "ACTIVE") {
        return rejected(operation, "VALIDATION", "Select an active employee.");
      }

      const advance = await withSerializable(async (tx) => {
        const created = await tx.salaryAdvance.create({
          data: {
            id: operation.recordId,
            employeeId: employee.id,
            amount: String(rounded),
            recoveryMonths,
            purpose: optionalText(payload.purpose, 500),
            requestDate: dateOnly(requestDate),
            createdById: user.id,
          },
        });
        await ensureFinanceClearance(tx, {
          // The desktop derives the claim id from the advance, so the decision it
          // queues later lands on the same clearance row.
          id: `fc-${created.id}`,
          sourceType: "salary_advance",
          sourceId: created.id,
          departmentCode: "FIN",
          description: `Salary advance for ${employee.fullName}`,
          amount: Number(created.amount),
          requestedById: user.id,
        });
        return created;
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.salary_advance.create",
        module: "finance",
        entityType: "SalaryAdvance",
        entityId: advance.id,
        description: `Requested salary advance of ${rounded.toLocaleString("en-TZ")} TZS for ${employee.fullName} from desktop synchronization`,
        newValue: { amount: String(rounded), recoveryMonths },
      });
      return { id: operation.id, status: "applied", record: await readable(user, advance.id) };
    }

    // UPDATE: recording the payment of an approved, cleared advance.
    if (!hasPermission(user, "finance.salary_advances.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to pay salary advances.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "PAID") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only recording an advance payment is supported.");
    }
    const paidOn = toDate(payload.paidAt) ?? new Date();
    const paymentReference = optionalText(payload.paymentReference, 80);

    const advance = await prisma.salaryAdvance.findUnique({ where: { id: operation.recordId } });
    if (!advance) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (operation.baseVersion && advance.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, advance.id),
        code: "VERSION_MISMATCH",
        error: "The cloud advance changed after this desktop opened it",
      };
    }
    if (advance.status !== "APPROVED") {
      return rejected(operation, "NOT_APPROVED", "Only an approved advance can be paid.");
    }

    try {
      await withSerializable(async (tx) => {
        const current = await tx.salaryAdvance.findUnique({ where: { id: advance.id } });
        if (!current || current.status !== "APPROVED") {
          throw new AdvanceWorkflowError("Only an approved advance can be paid.");
        }
        if (!(await requireSourceClearance(tx, "salary_advance", current.id))) {
          throw new AdvanceWorkflowError("This advance has not been cleared by Finance.");
        }
        const updated = await tx.salaryAdvance.updateMany({
          where: { id: current.id, status: "APPROVED" },
          data: {
            status: "PAID",
            paidById: user.id,
            paidAt: dateOnly(paidOn),
            paymentReference,
          },
        });
        if (updated.count === 0) throw new AdvanceWorkflowError("This advance is already paid.");
        await postLedgerEntry(tx, {
          entryDate: dateOnly(paidOn),
          direction: "OUTFLOW",
          category: "SALARY_ADVANCE",
          amount: Number(current.amount),
          description: `Salary advance paid${paymentReference ? ` · ${paymentReference}` : ""}`,
          sourceType: "salary_advance",
          sourceId: current.id,
          createdById: user.id,
        });
      });
    } catch (error) {
      if (error instanceof AdvanceWorkflowError) {
        return rejected(operation, "PAYMENT_REFUSED", error.message);
      }
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.salary_advance.pay",
      module: "finance",
      entityType: "SalaryAdvance",
      entityId: advance.id,
      description: "Recorded salary advance payment from desktop synchronization",
      newValue: { paymentReference },
    });
    return { id: operation.id, status: "applied", record: await readable(user, advance.id) };
  } catch (error) {
    console.error("[desktop-sync] salary advance operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this salary advance change yet",
    };
  }
}

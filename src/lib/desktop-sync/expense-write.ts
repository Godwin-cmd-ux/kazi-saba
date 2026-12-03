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

const EXPENSE_CATEGORIES = [
  "OFFICE",
  "UTILITIES",
  "TRANSPORT",
  "FUEL",
  "MAINTENANCE",
  "TRAVEL",
  "PROFESSIONAL",
  "OTHER",
] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

class ExpenseWorkflowError extends Error {}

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
  const definition = resourceDefinition("Expense");
  if (!definition) return null;
  const row = await prisma.expense.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("Expense", row) : null;
}

/**
 * Office expenses are raised once and later paid. Approval is not a desktop
 * action: Finance clears the expense through the clearance queue, which is what
 * moves it to APPROVED. A payment therefore needs an APPROVED expense whose
 * clearance is CLEARED, and it books the outflow in the finance ledger — the
 * same two steps the office-expense screen performs.
 */
export async function applyExpenseOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Expense");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Expense writes are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage office expenses.");
  }
  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Expenses are not deleted from the desktop.");
  }

  try {
    if (operation.type === "CREATE") {
      if (!hasPermission(user, "finance.expenses.create")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to raise expenses.");
      }
      const existing = await prisma.expense.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, existing.id) };
      }

      const payload = (operation.payload ?? {}) as Record<string, unknown>;
      const expenseDate = toDate(payload.expenseDate);
      if (!expenseDate) return rejected(operation, "VALIDATION", "Select the expense date.");
      if (dateOnly(expenseDate).getTime() > dateOnly(new Date()).getTime()) {
        return rejected(operation, "VALIDATION", "The expense date cannot be in the future.");
      }
      const category = text(payload.category).toUpperCase() || "OFFICE";
      if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
        return rejected(operation, "VALIDATION", "Select a valid expense category.");
      }
      const payee = text(payload.payee);
      if (payee.length < 2 || payee.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the payee.");
      }
      const description = text(payload.description);
      if (description.length < 3 || description.length > 500) {
        return rejected(operation, "VALIDATION", "Describe the expense.");
      }
      const amount = toNumber(payload.amount);
      if (amount === null || amount <= 0 || amount > 1_000_000_000_000) {
        return rejected(operation, "VALIDATION", "Enter a valid amount.");
      }
      const rounded = roundMoney(amount);
      if (rounded < 0.01) return rejected(operation, "VALIDATION", "Enter a valid amount.");

      const departmentId = text(payload.departmentId);
      if (departmentId) {
        const department = await prisma.department.findUnique({
          where: { id: departmentId },
          select: { id: true },
        });
        if (!department) return rejected(operation, "VALIDATION", "Select a valid department.");
      }

      const expense = await withSerializable(async (tx) => {
        const created = await tx.expense.create({
          data: {
            id: operation.recordId,
            expenseDate: dateOnly(expenseDate),
            category: category as never,
            payee,
            description,
            amount: String(rounded),
            supportingRef: optionalText(payload.supportingRef, 80),
            departmentId: departmentId || null,
            createdById: user.id,
          },
        });
        await ensureFinanceClearance(tx, {
          // The desktop derives the claim id from the expense, so the decision it
          // queues later lands on the same clearance row.
          id: `fc-${created.id}`,
          sourceType: "expense",
          sourceId: created.id,
          departmentCode: "FIN",
          description: `Expense for ${created.payee}`,
          amount: Number(created.amount),
          requestedById: user.id,
        });
        return created;
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.expense.create",
        module: "finance",
        entityType: "Expense",
        entityId: expense.id,
        description: `Submitted expense claim of ${rounded.toLocaleString("en-TZ")} TZS to ${payee} from desktop synchronization`,
        newValue: { amount: String(rounded), category },
      });
      return { id: operation.id, status: "applied", record: await readable(user, expense.id) };
    }

    // UPDATE: recording the payment of an approved, cleared expense.
    if (!hasPermission(user, "finance.expenses.create")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to pay expenses.");
    }
    const payload = (operation.payload ?? {}) as Record<string, unknown>;
    if (text(payload.status).toUpperCase() !== "PAID") {
      return rejected(operation, "UNSUPPORTED_UPDATE", "Only recording an expense payment is supported.");
    }
    const method = text(payload.paymentMethod).toUpperCase() || "BANK_TRANSFER";
    if (!(PAYMENT_METHODS as readonly string[]).includes(method)) {
      return rejected(operation, "VALIDATION", "Select a valid payment method.");
    }
    // The local row uses the column name (`paidAt`); the website form calls it
    // `paidOn`. Accept both so a queued payment is never refused on the name.
    const paidOn = toDate(payload.paidAt) ?? toDate(payload.paidOn);
    if (!paidOn) return rejected(operation, "VALIDATION", "Select the payment date.");

    const expense = await prisma.expense.findUnique({ where: { id: operation.recordId } });
    if (!expense) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (operation.baseVersion && expense.updatedAt.toISOString() !== operation.baseVersion) {
      return {
        id: operation.id,
        status: "conflict",
        record: await readable(user, expense.id),
        code: "VERSION_MISMATCH",
        error: "The cloud expense changed after this desktop opened it",
      };
    }
    if (expense.status !== "APPROVED") {
      return rejected(operation, "NOT_APPROVED", "Only an approved expense can be paid.");
    }

    try {
      await withSerializable(async (tx) => {
        const current = await tx.expense.findUnique({ where: { id: expense.id } });
        if (!current || current.status !== "APPROVED") {
          throw new ExpenseWorkflowError("Only an approved expense can be paid.");
        }
        if (!(await requireSourceClearance(tx, "expense", current.id))) {
          throw new ExpenseWorkflowError("This expense has not been cleared by Finance.");
        }
        const updated = await tx.expense.updateMany({
          where: { id: current.id, status: "APPROVED" },
          data: {
            status: "PAID",
            paidById: user.id,
            paidAt: dateOnly(paidOn),
            paymentMethod: method as never,
            paymentReference: optionalText(payload.paymentReference, 80),
          },
        });
        if (updated.count === 0) throw new ExpenseWorkflowError("This expense is already paid.");
        await postLedgerEntry(tx, {
          entryDate: dateOnly(paidOn),
          direction: "OUTFLOW",
          category: "EXPENSE",
          amount: Number(current.amount),
          description: `Office expense paid to ${current.payee}`,
          sourceType: "expense",
          sourceId: current.id,
          createdById: user.id,
        });
      });
    } catch (error) {
      if (error instanceof ExpenseWorkflowError) {
        return rejected(operation, "PAYMENT_REFUSED", error.message);
      }
      throw error;
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.expense.pay",
      module: "finance",
      entityType: "Expense",
      entityId: expense.id,
      description: "Recorded office expense payment from desktop synchronization",
      newValue: { method },
    });
    return { id: operation.id, status: "applied", record: await readable(user, expense.id) };
  } catch (error) {
    console.error("[desktop-sync] expense operation failed", error);
    return {
      id: operation.id,
      status: "retry",
      error: "The server could not apply this expense change yet",
    };
  }
}

import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { roundMoney, toAmount } from "@/lib/finance/format";
import { canManageDebtorAccount, canModifyDebtTransaction } from "@/lib/finance/visibility";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { debtorRepaymentCapacity, withSerializable } from "@/lib/finance/ledger";
import { serializeRow } from "./models";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { readableSelectFor, resourceDefinition } from "./resources";

const ACCOUNT_TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
const TRANSACTION_TYPES = ["ADVANCE", "CHARGE", "REPAYMENT", "CREDIT"] as const;

class DebtWorkflowError extends Error {}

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
  resource: "DebtorAccount" | "DebtTransaction",
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition(resource);
  if (!definition) return null;
  const row =
    resource === "DebtorAccount"
      ? await prisma.debtorAccount.findUnique({ where: { id }, select: readableSelectFor(user, definition) })
      : await prisma.debtTransaction.findUnique({ where: { id }, select: readableSelectFor(user, definition) });
  return row ? serializeRow(resource, row as Record<string, unknown>) : null;
}

function canCreateFor(user: SessionUser, type: string): boolean {
  return (
    hasPermission(user, "finance.debts.manage") ||
    (type === "MINER" && hasPermission(user, "finance.miner_advances.create"))
  );
}

/**
 * Debtor accounts: opened once, renamed when the contact details change, and
 * deleted only while nothing on them has been approved or cleared — the account
 * and its drafts are withdrawn together, exactly as the website withdraws them.
 */
export async function applyDebtorAccountOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("DebtorAccount");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Debtor accounts are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage debtor accounts.");
  }

  try {
    const payload = (operation.payload ?? {}) as Record<string, unknown>;

    if (operation.type === "CREATE") {
      const type = text(payload.type).toUpperCase() || "OTHER";
      if (!canCreateFor(user, type)) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to open this kind of account.");
      }
      if (!(ACCOUNT_TYPES as readonly string[]).includes(type)) {
        return rejected(operation, "VALIDATION", "Select a valid account type.");
      }
      const name = text(payload.name);
      if (name.length < 2 || name.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the account name.");
      }
      const existing = await prisma.debtorAccount.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "DebtorAccount", existing.id) };
      }
      const duplicate = await prisma.debtorAccount.findFirst({
        where: { type: type as never, name: { equals: name, mode: "insensitive" } },
        select: { id: true },
      });
      if (duplicate) {
        return rejected(operation, "DUPLICATE", "An account with this name already exists for this type.");
      }

      const account = await prisma.debtorAccount.create({
        data: {
          id: operation.recordId,
          type: type as never,
          name,
          phone: optionalText(payload.phone, 40),
          email: optionalText(payload.email, 120),
          notes: optionalText(payload.notes, 1_000),
          createdById: user.id,
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.debtor.create",
        module: "finance",
        entityType: "DebtorAccount",
        entityId: account.id,
        description: `Opened ${type.toLowerCase()} debtor account for ${name} from desktop synchronization`,
        newValue: { type, name },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "DebtorAccount", account.id) };
    }

    const account = await prisma.debtorAccount.findUnique({
      where: { id: operation.recordId },
      include: { transactions: { select: { id: true, status: true } } },
    });
    if (!account) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (!canManageDebtorAccount(user, account)) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to change this account.");
    }

    if (operation.type === "UPDATE") {
      const name = text(payload.name);
      if (name.length < 2 || name.length > 120) {
        return rejected(operation, "VALIDATION", "Enter the account name.");
      }
      const updated = await prisma.debtorAccount.update({
        where: { id: account.id },
        data: {
          name,
          phone: optionalText(payload.phone, 40),
          email: optionalText(payload.email, 120),
          notes: optionalText(payload.notes, 1_000),
        },
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.debtor.update",
        module: "finance",
        entityType: "DebtorAccount",
        entityId: account.id,
        description: `Updated ${account.type.toLowerCase()} debtor account for ${name} from desktop synchronization`,
        oldValue: { name: account.name, phone: account.phone, email: account.email, notes: account.notes },
        newValue: { name, phone: optionalText(payload.phone, 40), email: optionalText(payload.email, 120) },
      });
      return { id: operation.id, status: "applied", record: await readable(user, "DebtorAccount", updated.id) };
    }

    // DELETE: withdraw the account together with its drafts.
    if (account.transactions.some((row) => row.status === "APPROVED")) {
      return rejected(operation, "ACCOUNT_POSTED", "Accounts with approved transactions stay on the books.");
    }
    try {
      await withSerializable(async (tx) => {
        const current = await tx.debtorAccount.findUnique({
          where: { id: account.id },
          include: { transactions: { select: { id: true, status: true } } },
        });
        if (!current || current.transactions.some((row) => row.status === "APPROVED")) {
          throw new DebtWorkflowError("Accounts with approved transactions stay on the books.");
        }
        const transactionIds = current.transactions.map((row) => row.id);
        if (transactionIds.length > 0) {
          const clearances = await tx.financeClearance.findMany({
            where: { sourceType: "debt_transaction", sourceId: { in: transactionIds } },
            select: { id: true, status: true },
          });
          if (clearances.some((clearance) => clearance.status === "CLEARED")) {
            throw new DebtWorkflowError("Accounts with cleared transactions stay on the books.");
          }
          const clearanceIds = clearances.map((clearance) => clearance.id);
          if (clearanceIds.length > 0) {
            await tx.financeClearanceEvent.deleteMany({ where: { clearanceId: { in: clearanceIds } } });
            await tx.financeClearance.deleteMany({
              where: { id: { in: clearanceIds }, status: { in: ["PENDING", "REJECTED"] } },
            });
          }
          await tx.debtTransaction.deleteMany({
            where: { id: { in: transactionIds }, status: { in: ["PENDING", "REJECTED"] } },
          });
        }
        const removed = await tx.debtorAccount.deleteMany({ where: { id: current.id } });
        if (removed.count === 0) throw new DebtWorkflowError("The account could not be withdrawn.");
      });
    } catch (error) {
      if (error instanceof DebtWorkflowError) {
        return rejected(operation, "ACCOUNT_POSTED", error.message);
      }
      throw error;
    }
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.debtor.delete",
      module: "finance",
      entityType: "DebtorAccount",
      entityId: account.id,
      description: `Deleted ${account.type.toLowerCase()} debtor account for ${account.name} from desktop synchronization`,
      oldValue: {
        name: account.name,
        type: account.type,
        withdrawnTransactions: account.transactions.length,
      },
    });
    return { id: operation.id, status: "applied", record: null };
  } catch (error) {
    console.error("[desktop-sync] debtor account operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this account change yet" };
  }
}

/**
 * Debt transactions: a draft is raised once with a clearance, may be corrected
 * while it is still unapproved, and may be withdrawn. Editing or deleting an
 * approved transaction moves the ledger, revises the clearance and notifies the
 * Super Administrators, so those changes stay on the website for now and the
 * desktop refuses them with a clear message.
 */
export async function applyDebtTransactionOperation(
  user: SessionUser,
  operation: DesktopOperation,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("DebtTransaction");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Debt transactions are unavailable.");
  }
  if (!hasDepartmentAccess(user, "finance")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to manage debt transactions.");
  }

  try {
    const payload = (operation.payload ?? {}) as Record<string, unknown>;

    if (operation.type === "CREATE") {
      const accountId = text(payload.accountId);
      const account = await prisma.debtorAccount.findUnique({ where: { id: accountId } });
      if (!account) return rejected(operation, "VALIDATION", "The account could not be found.");
      if (!canCreateFor(user, account.type)) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to record this transaction.");
      }
      const type = text(payload.type).toUpperCase() || "ADVANCE";
      if (!(TRANSACTION_TYPES as readonly string[]).includes(type)) {
        return rejected(operation, "VALIDATION", "Select a valid transaction type.");
      }
      const amount = toNumber(payload.amount);
      if (amount === null || amount <= 0 || amount > 1_000_000_000_000) {
        return rejected(operation, "VALIDATION", "Enter a valid amount.");
      }
      const rounded = roundMoney(amount);
      if (rounded < 0.01) return rejected(operation, "VALIDATION", "Enter a valid amount.");
      const transactionDate = toDate(payload.transactionDate);
      if (!transactionDate) return rejected(operation, "VALIDATION", "Select the transaction date.");

      const existing = await prisma.debtTransaction.findUnique({ where: { id: operation.recordId } });
      if (existing) {
        return { id: operation.id, status: "duplicate", record: await readable(user, "DebtTransaction", existing.id) };
      }

      try {
        await withSerializable(async (tx) => {
          await tx.debtorAccount.update({ where: { id: account.id }, data: { updatedAt: new Date() } });
          if (type === "REPAYMENT" || type === "CREDIT") {
            const available = await debtorRepaymentCapacity(tx, account.id);
            if (rounded > available + 0.005) {
              throw new DebtWorkflowError("The repayment is more than the outstanding balance.");
            }
          }
          const created = await tx.debtTransaction.create({
            data: {
              id: operation.recordId,
              accountId: account.id,
              type: type as never,
              amount: String(rounded),
              transactionDate: dateOnly(transactionDate),
              reference: optionalText(payload.reference, 80),
              notes: optionalText(payload.notes, 1_000),
              createdById: user.id,
            },
          });
          await ensureFinanceClearance(tx, {
            id: `fc-${created.id}`,
            sourceType: "debt_transaction",
            sourceId: created.id,
            departmentCode: "FIN",
            description: `${created.type} for ${account.name}`,
            amount: Number(created.amount),
            requestedById: user.id,
          });
        });
      } catch (error) {
        if (error instanceof DebtWorkflowError) {
          return rejected(operation, "OVER_REPAYMENT", error.message);
        }
        throw error;
      }

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.debt.transaction.create",
        module: "finance",
        entityType: "DebtTransaction",
        entityId: operation.recordId,
        description: `Recorded ${type.toLowerCase()} of ${rounded.toLocaleString("en-TZ")} TZS for ${account.name} from desktop synchronization`,
        newValue: { type, amount: String(rounded), account: account.name },
      });
      return {
        id: operation.id,
        status: "applied",
        record: await readable(user, "DebtTransaction", operation.recordId),
      };
    }

    const transaction = await prisma.debtTransaction.findUnique({
      where: { id: operation.recordId },
      include: { account: true },
    });
    if (!transaction) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
    }
    if (!canModifyDebtTransaction(user, transaction.account, transaction)) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to change this transaction.");
    }
    if (transaction.status === "APPROVED") {
      return rejected(
        operation,
        "APPROVED_REQUIRES_ONLINE",
        "An approved transaction moves the ledger when it is corrected, so it can only be changed while connected.",
      );
    }
    if (operation.type === "DELETE") {
      try {
        await withSerializable(async (tx) => {
          const clearance = await tx.financeClearance.findUnique({
            where: { sourceType_sourceId: { sourceType: "debt_transaction", sourceId: transaction.id } },
          });
          if (!clearance || clearance.status !== "CLEARED") {
            if (clearance) {
              await tx.financeClearanceEvent.deleteMany({ where: { clearanceId: clearance.id } });
              await tx.financeClearance.delete({ where: { id: clearance.id } });
            }
            const deleted = await tx.debtTransaction.deleteMany({
              where: { id: transaction.id, status: { in: ["PENDING", "REJECTED"] } },
            });
            if (deleted.count === 0) throw new DebtWorkflowError("This transaction can no longer be withdrawn.");
            await tx.debtorAccount.update({
              where: { id: transaction.accountId },
              data: { updatedAt: new Date() },
            });
            return;
          }
          throw new DebtWorkflowError("A cleared transaction cannot be withdrawn from the desktop.");
        });
      } catch (error) {
        if (error instanceof DebtWorkflowError) {
          return rejected(operation, "TRANSACTION_LOCKED", error.message);
        }
        throw error;
      }
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "finance.debt.transaction.delete",
        module: "finance",
        entityType: "DebtTransaction",
        entityId: transaction.id,
        description: `Withdrew unapproved ${transaction.type.toLowerCase()} of ${toAmount(transaction.amount)} TZS for ${transaction.account.name} from desktop synchronization`,
        oldValue: {
          type: transaction.type,
          amount: String(transaction.amount),
          status: transaction.status,
          createdById: transaction.createdById,
        },
      });
      return { id: operation.id, status: "applied", record: null };
    }

    // UPDATE: correct a draft and resubmit it for clearance.
    const type = text(payload.type).toUpperCase() || transaction.type;
    if (!(TRANSACTION_TYPES as readonly string[]).includes(type)) {
      return rejected(operation, "VALIDATION", "Select a valid transaction type.");
    }
    const amount = toNumber(payload.amount);
    if (amount === null || amount <= 0 || amount > 1_000_000_000_000) {
      return rejected(operation, "VALIDATION", "Enter a valid amount.");
    }
    const rounded = roundMoney(amount);
    if (rounded < 0.01) return rejected(operation, "VALIDATION", "Enter a valid amount.");
    const transactionDate = toDate(payload.transactionDate);
    if (!transactionDate) return rejected(operation, "VALIDATION", "Select the transaction date.");

    try {
      await withSerializable(async (tx) => {
        const current = await tx.debtTransaction.findUnique({
          where: { id: transaction.id },
          include: { account: true },
        });
        if (!current || current.status === "APPROVED") {
          throw new DebtWorkflowError("This transaction can no longer be changed.");
        }
        if (type === "REPAYMENT" || type === "CREDIT") {
          const available = await debtorRepaymentCapacity(tx, current.accountId, current.id);
          if (rounded > available + 0.005) {
            throw new DebtWorkflowError("The repayment is more than the outstanding balance.");
          }
        }
        const updated = await tx.debtTransaction.updateMany({
          where: { id: current.id, status: { in: ["PENDING", "REJECTED"] } },
          data: {
            type: type as never,
            amount: String(rounded),
            transactionDate: dateOnly(transactionDate),
            reference: optionalText(payload.reference, 80),
            notes: optionalText(payload.notes, 1_000),
            status: "PENDING",
            decidedById: null,
            decidedAt: null,
            decisionNote: null,
          },
        });
        if (updated.count === 0) throw new DebtWorkflowError("This transaction can no longer be changed.");
        await ensureFinanceClearance(tx, {
          sourceType: "debt_transaction",
          sourceId: current.id,
          departmentCode: "FIN",
          description: `${type} for ${current.account.name}`,
          amount: rounded,
          requestedById: user.id,
          forceRefresh: true,
        });
      });
    } catch (error) {
      if (error instanceof DebtWorkflowError) {
        return rejected(operation, "TRANSACTION_LOCKED", error.message);
      }
      throw error;
    }
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "finance.debt.transaction.update",
      module: "finance",
      entityType: "DebtTransaction",
      entityId: transaction.id,
      description: `Updated ${type.toLowerCase()} of ${rounded.toLocaleString("en-TZ")} TZS for ${transaction.account.name} and resubmitted it for approval from desktop synchronization`,
      oldValue: {
        type: transaction.type,
        amount: String(transaction.amount),
        transactionDate: transaction.transactionDate,
        status: transaction.status,
      },
      newValue: { type, amount: String(rounded), status: "PENDING" },
    });
    return {
      id: operation.id,
      status: "applied",
      record: await readable(user, "DebtTransaction", transaction.id),
    };
  } catch (error) {
    console.error("[desktop-sync] debt transaction operation failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this transaction yet" };
  }
}

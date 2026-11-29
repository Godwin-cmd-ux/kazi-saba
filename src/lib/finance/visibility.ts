import type { DebtorAccount, DebtTransaction } from "@prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasSuperAdminRole } from "@/lib/roles";

/**
 * Runs a sensitive read-only server query only for a Super Administrator.
 * Operational roles receive null and the query callback is never invoked.
 * This must not be used to gate mutations.
 */
export function superAdminOnly<T>(roleKeys: readonly string[], query: () => T): T | null {
  return hasSuperAdminRole([...roleKeys]) ? query() : null;
}

/**
 * Salary advances become actual outstanding liabilities only after payment.
 * Pending, approved and rejected requests must not display the requested
 * amount as an outstanding balance.
 */
export function actualSalaryAdvanceOutstanding(
  status: string,
  postedBalance: number | null | undefined,
): number {
  return status === "PAID" || status === "CLOSED" ? Math.max(0, postedBalance ?? 0) : 0;
}

export function canManageDebtorAccount(
  user: Pick<SessionUser, "id" | "permissions">,
  account: Pick<DebtorAccount, "type" | "createdById">,
): boolean {
  return hasPermission(user, "finance.debts.manage") ||
    (account.type === "MINER" &&
      hasPermission(user, "finance.miner_advances.create") &&
      account.createdById === user.id);
}

export function canManageUnapprovedDebtTransaction(
  user: Pick<SessionUser, "id" | "permissions">,
  account: Pick<DebtorAccount, "type">,
  transaction: Pick<DebtTransaction, "createdById" | "status">,
): boolean {
  const canCreate = hasPermission(user, "finance.debts.manage") ||
    (account.type === "MINER" && hasPermission(user, "finance.miner_advances.create"));
  return canCreate &&
    (transaction.createdById === user.id || hasPermission(user, "finance.debts.manage")) &&
    (transaction.status === "PENDING" || transaction.status === "REJECTED");
}

import type { Prisma, PrismaClient } from "@prisma/client";
import type { SessionUser } from "@/lib/auth/session";
import { canBypassMakerChecker, hasDepartmentAccess } from "@/lib/hr/access";
import { hasPermission } from "@/lib/rbac";

type Db = PrismaClient | Prisma.TransactionClient;

export type ClearanceRequest = {
  /** Desktop-raised claims supply their own id so the decision can be queued. */
  id?: string;
  sourceType: string;
  sourceId: string;
  departmentCode: string;
  description: string;
  amount: number;
  requestedById: string;
  forceRefresh?: boolean;
};

/**
 * Creates or refreshes a Finance clearance request for a money-related record.
 * A rejected or re-valued request is put back into PENDING and the change is
 * recorded in the clearance history so stale approval never covers a new amount.
 */
export async function ensureFinanceClearance(db: Db, data: ClearanceRequest) {
  const { forceRefresh, ...request } = data;
  const existing = await db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType: request.sourceType, sourceId: request.sourceId } },
  });

  if (!existing) {
    const created = await db.financeClearance.create({ data: request });

    await db.financeClearanceEvent.create({
      data: { clearanceId: created.id, actorId: request.requestedById, action: "REQUESTED" },
    });
    return created;
  }

  const amountChanged = Number(existing.amount) !== Number(request.amount);
  if (amountChanged || existing.status === "REJECTED" || forceRefresh) {
    const updated = await db.financeClearance.update({
      where: { id: existing.id },
      data: {
        departmentCode: request.departmentCode,
        description: request.description,
        amount: request.amount,
        requestedById: request.requestedById,
        status: "PENDING",
        decidedById: null,
        decidedAt: null,
        decisionNote: null,
      },
    });
    await db.financeClearanceEvent.create({
      data: {
        clearanceId: updated.id,
        actorId: request.requestedById,
        action: amountChanged ? "AMOUNT_CHANGED" : forceRefresh ? "SOURCE_CHANGED" : "RESUBMITTED",
        note: amountChanged ? `Amount changed to ${request.amount}` : undefined,
      },
    });
    return updated;
  }

  return existing;
}

/**
 * Rewrites the value of a request Finance already decided on without reopening
 * it, and records the revision in the clearance history so a cleared status can
 * never silently stand for a different amount.
 */
export async function reviseFinanceClearance(
  db: Db,
  data: {
    sourceType: string;
    sourceId: string;
    description: string;
    amount: number;
    actorId: string;
    note: string;
  },
) {
  const existing = await db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType: data.sourceType, sourceId: data.sourceId } },
  });
  if (!existing) return null;

  const updated = await db.financeClearance.update({
    where: { id: existing.id },
    data: { description: data.description, amount: data.amount },
  });
  await db.financeClearanceEvent.create({
    data: {
      clearanceId: updated.id,
      actorId: data.actorId,
      action: "SOURCE_CHANGED",
      note: data.note,
    },
  });
  return updated;
}

/** Records a Finance decision to clear a source record. */
export async function clearFinanceClearance(
  db: Db,
  sourceType: string,
  sourceId: string,
  actorId: string,
  note?: string,
) {
  const clearance = await db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType, sourceId } },
  });
  if (!clearance) return null;
  if (clearance.status === "CLEARED") return clearance;

  const updated = await db.financeClearance.update({
    where: { id: clearance.id },
    data: {
      status: "CLEARED",
      decidedById: actorId,
      decidedAt: new Date(),
      decisionNote: note ?? null,
    },
  });
  await db.financeClearanceEvent.create({
    data: { clearanceId: updated.id, actorId, action: "CLEARED", note: note ?? null },
  });
  return updated;
}

/** Records a Finance decision to reject a source record. */
export async function rejectFinanceClearance(
  db: Db,
  sourceType: string,
  sourceId: string,
  actorId: string,
  note?: string,
) {
  const clearance = await db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType, sourceId } },
  });
  if (!clearance || clearance.status !== "PENDING") return clearance;

  const updated = await db.financeClearance.update({
    where: { id: clearance.id },
    data: {
      status: "REJECTED",
      decidedById: actorId,
      decidedAt: new Date(),
      decisionNote: note ?? null,
    },
  });
  await db.financeClearanceEvent.create({
    data: { clearanceId: updated.id, actorId, action: "REJECTED", note: note ?? null },
  });
  return updated;
}

export async function sourceClearance(db: Db, sourceType: string, sourceId: string) {
  return db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType, sourceId } },
    include: {
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      events: {
        orderBy: { createdAt: "asc" },
        include: { actor: { select: { fullName: true } } },
      },
    },
  });
}

export function canDecideClearance(user: SessionUser, requestedById: string): boolean {
  return (
    hasDepartmentAccess(user, "finance") &&
    hasPermission(user, "finance.clearance.act") &&
    (user.id !== requestedById || canBypassMakerChecker(user))
  );
}

export function clearanceStatusKey(status: "PENDING" | "CLEARED" | "REJECTED") {
  return status === "CLEARED" ? "approved" as const : status === "REJECTED" ? "rejected" as const : "pending" as const;
}

export function clearanceSourceHref(sourceType: string, sourceId: string): string | null {
  const routes: Record<string, string> = {
    finance_sale: "/finance/sales",
    sale_payment: "/finance/sales",
    debt_transaction: "/finance/debts",
    expense: "/finance/expenses",
    salary_advance: "/finance/salary-advances",
    payroll_run: "/finance/payroll",
    chemical_sale: "/chemicals/sales",
    gold_purchase: "/gold/purchases",
    gold_sale: "/gold/sales",
    purchase_order: "/procurement/purchase-orders",
    supplier_invoice: "/procurement/invoices",
    external_contract: "/management/external-contracts",
  };
  const base = routes[sourceType];
  if (!base) return null;
  if (sourceType === "sale_payment" || sourceType === "debt_transaction") return base;
  return `${base}/${sourceId}`;
}

export async function requireSourceClearance(
  db: Db,
  sourceType: string,
  sourceId: string,
): Promise<boolean> {
  const clearance = await db.financeClearance.findUnique({
    where: { sourceType_sourceId: { sourceType, sourceId } },
    select: { status: true },
  });
  return clearance?.status === "CLEARED";
}

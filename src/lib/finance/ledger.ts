import { Prisma, type PrismaClient } from "@prisma/client";
import { roundMoney, toAmount } from "@/lib/finance/format";

type Db = PrismaClient | Prisma.TransactionClient;

export { withSerializable } from "@/lib/chemicals/ledger";

const DEBT_EFFECT: Record<string, number> = {
  ADVANCE: 1,
  CHARGE: 1,
  REPAYMENT: -1,
  CREDIT: -1,
};

export async function debtorBalances(db: Db, accountIds: string[]): Promise<Map<string, number>> {
  const balances = new Map<string, number>();
  if (accountIds.length === 0) return balances;

  const groups = await db.debtTransaction.groupBy({
    by: ["accountId", "type"],
    where: { accountId: { in: accountIds }, status: "APPROVED" },
    _sum: { amount: true },
  });

  for (const group of groups) {
    const current = balances.get(group.accountId) ?? 0;
    const effect = DEBT_EFFECT[group.type] ?? 0;
    balances.set(group.accountId, roundMoney(current + effect * toAmount(group._sum.amount ?? 0)));
  }
  return balances;
}

export async function debtorBalance(db: Db, accountId: string): Promise<number> {
  const balances = await debtorBalances(db, [accountId]);
  return balances.get(accountId) ?? 0;
}

export async function debtorRepaymentCapacity(
  db: Db,
  accountId: string,
  excludeTransactionId?: string,
  reviseFrom?: { type: string; amount: number },
): Promise<number> {
  let outstanding = await debtorBalance(db, accountId);
  if (reviseFrom) {
    // An approved row is being corrected: its posted effect is still the old
    // amount, so put that contribution back before measuring what is available.
    outstanding = roundMoney(outstanding - (DEBT_EFFECT[reviseFrom.type] ?? 0) * reviseFrom.amount);
  }
  const pending = await db.debtTransaction.groupBy({
    by: ["type"],
    where: {
      accountId,
      status: "PENDING",
      type: { in: ["REPAYMENT", "CREDIT"] },
      ...(excludeTransactionId ? { id: { not: excludeTransactionId } } : {}),
    },
    _sum: { amount: true },
  });
  const reserved = pending.reduce((sum, row) => sum + toAmount(row._sum.amount ?? 0), 0);
  return roundMoney(Math.max(0, outstanding - reserved));
}

export async function salaryAdvanceBalances(
  db: Db,
  advanceIds: string[],
): Promise<Map<string, number>> {
  const balances = new Map<string, number>();
  if (advanceIds.length === 0) return balances;

  const advances = await db.salaryAdvance.findMany({
    where: { id: { in: advanceIds } },
    select: { id: true, amount: true },
  });
  const recoveries = await db.salaryAdvanceRecovery.groupBy({
    by: ["advanceId"],
    where: {
      advanceId: { in: advanceIds },
      payrollItem: { run: { status: "POSTED" } },
    },
    _sum: { amount: true },
  });
  const recovered = new Map(recoveries.map((row) => [row.advanceId, toAmount(row._sum.amount ?? 0)]));

  for (const advance of advances) {
    balances.set(
      advance.id,
      roundMoney(toAmount(advance.amount) - (recovered.get(advance.id) ?? 0)),
    );
  }
  return balances;
}

export async function salaryAdvanceBalance(db: Db, advanceId: string): Promise<number> {
  const balances = await salaryAdvanceBalances(db, [advanceId]);
  return balances.get(advanceId) ?? 0;
}

export async function taxBandsFor(db: Db, effectiveOn: Date) {
  const latest = await db.payrollTaxBand.findFirst({
    where: { effectiveFrom: { lte: effectiveOn } },
    orderBy: { effectiveFrom: "desc" },
    select: { effectiveFrom: true },
  });
  if (!latest) return [];
  const rows = await db.payrollTaxBand.findMany({
    where: { effectiveFrom: latest.effectiveFrom },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map((row) => ({
    label: row.label,
    lowerBound: toAmount(row.lowerBound),
    upperBound: row.upperBound === null ? null : toAmount(row.upperBound),
    fixedAmount: toAmount(row.fixedAmount),
    rate: toAmount(row.rate),
  }));
}

export type PayeBand = {
  label?: string;
  lowerBound: number;
  upperBound: number | null;
  fixedAmount: number;
  rate: number;
};

export function computePaye(taxable: number, bands: PayeBand[]): number {
  if (taxable <= 0 || bands.length === 0) return 0;
  const sorted = [...bands].sort((a, b) => a.lowerBound - b.lowerBound);
  let band = sorted[0];
  for (const candidate of sorted) {
    if (taxable >= candidate.lowerBound) band = candidate;
  }
  const upper = band.upperBound ?? taxable;
  const amount = band.fixedAmount + band.rate * Math.max(0, Math.min(taxable, upper) - band.lowerBound);
  return roundMoney(Math.max(0, amount));
}

export function computeNssf(gross: number, rate: number): number {
  return roundMoney(Math.max(0, gross) * Math.max(0, rate));
}

export async function postLedgerEntry(
  db: Db,
  entry: {
    entryDate: Date;
    direction: "INFLOW" | "OUTFLOW";
    category:
      | "SALES"
      | "COLLECTION"
      | "EXPENSE"
      | "MINER_ADVANCE"
      | "MINER_REPAYMENT"
      | "SALARY_ADVANCE"
      | "PAYROLL"
      | "PROCUREMENT"
      | "GOLD_PURCHASE"
      | "GOLD_SALE"
      | "OTHER";
    amount: number;
    description: string;
    sourceType: string;
    sourceId: string;
    createdById?: string | null;
  },
) {
  return db.financeLedgerEntry.upsert({
    where: { sourceType_sourceId: { sourceType: entry.sourceType, sourceId: entry.sourceId } },
    update: {},
    create: {
      entryDate: entry.entryDate,
      direction: entry.direction,
      category: entry.category,
      amount: String(roundMoney(entry.amount)),
      description: entry.description,
      sourceType: entry.sourceType,
      sourceId: entry.sourceId,
      createdById: entry.createdById ?? null,
    },
  });
}

export function monthEnd(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 0));
}

const DEBT_POSTING: Record<
  string,
  { direction: "INFLOW" | "OUTFLOW"; category: "MINER_ADVANCE" | "MINER_REPAYMENT" }
> = {
  ADVANCE: { direction: "OUTFLOW", category: "MINER_ADVANCE" },
  REPAYMENT: { direction: "INFLOW", category: "MINER_REPAYMENT" },
};

/**
 * Keeps the posted cash-flow row in step when an approved advance or repayment
 * is corrected, and withdraws it when the correction moves the record to a type
 * that never posts to the ledger.
 */
export async function syncDebtTransactionLedgerEntry(
  db: Db,
  transaction: { id: string; type: string; amount: number; transactionDate: Date },
  accountName: string,
  actorId: string,
) {
  const existing = await db.financeLedgerEntry.findUnique({
    where: { sourceType_sourceId: { sourceType: "debt_transaction", sourceId: transaction.id } },
  });
  const posting = DEBT_POSTING[transaction.type];

  if (!posting) {
    if (existing) await db.financeLedgerEntry.delete({ where: { id: existing.id } });
    return;
  }

  const description = transaction.type === "ADVANCE"
    ? `Advance issued to ${accountName}`
    : `Repayment received from ${accountName}`;

  if (existing) {
    await db.financeLedgerEntry.update({
      where: { id: existing.id },
      data: {
        entryDate: transaction.transactionDate,
        direction: posting.direction,
        category: posting.category,
        amount: String(roundMoney(transaction.amount)),
        description,
      },
    });
    return;
  }

  await postLedgerEntry(db, {
    entryDate: transaction.transactionDate,
    direction: posting.direction,
    category: posting.category,
    amount: transaction.amount,
    description,
    sourceType: "debt_transaction",
    sourceId: transaction.id,
    createdById: actorId,
  });
}

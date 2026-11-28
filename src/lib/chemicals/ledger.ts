import { Prisma, type PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";

type Db = PrismaClient | Prisma.TransactionClient;

export function movementDelta(type: string, quantity: number): number {
  return type === "RECEIPT" || type === "ADJUSTMENT_POSITIVE" ? quantity : -quantity;
}

export async function batchBalances(db: Db, batchIds: string[]): Promise<Map<string, number>> {
  const balances = new Map<string, number>();
  if (batchIds.length === 0) return balances;

  const groups = await db.chemicalMovement.groupBy({
    by: ["batchId", "type"],
    where: { batchId: { in: batchIds } },
    _sum: { quantity: true },
  });

  for (const group of groups) {
    const current = balances.get(group.batchId) ?? 0;
    balances.set(
      group.batchId,
      current + movementDelta(group.type, Number(group._sum.quantity ?? 0)),
    );
  }
  return balances;
}

export async function batchReservations(
  db: Db,
  batchIds: string[],
): Promise<Map<string, number>> {
  const reservations = new Map<string, number>();
  if (batchIds.length === 0) return reservations;

  const [issueGroups, saleGroups] = await Promise.all([
    db.chemicalIssueLine.groupBy({
      by: ["batchId"],
      where: { batchId: { in: batchIds }, issue: { status: "PENDING" } },
      _sum: { quantity: true },
    }),
    db.chemicalSale.groupBy({
      by: ["batchId"],
      where: { batchId: { in: batchIds }, status: "SUBMITTED" },
      _sum: { quantity: true },
    }),
  ]);

  for (const group of [...issueGroups, ...saleGroups]) {
    reservations.set(
      group.batchId,
      (reservations.get(group.batchId) ?? 0) + Number(group._sum.quantity ?? 0),
    );
  }
  return reservations;
}

export async function stockSnapshot(
  db: Db,
  batchIds: string[],
): Promise<{ balances: Map<string, number>; reservations: Map<string, number> }> {
  const [balances, reservations] = await Promise.all([
    batchBalances(db, batchIds),
    batchReservations(db, batchIds),
  ]);
  return { balances, reservations };
}

export async function batchBalance(db: Db, batchId: string): Promise<number> {
  const balances = await batchBalances(db, [batchId]);
  return balances.get(batchId) ?? 0;
}

export async function withSerializable<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 15_000,
      });
    } catch (error) {
      lastError = error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export class InsufficientStockError extends Error {
  constructor() {
    super("Insufficient stock");
    this.name = "InsufficientStockError";
  }
}

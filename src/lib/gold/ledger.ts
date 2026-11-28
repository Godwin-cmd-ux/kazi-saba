import { Prisma, type PrismaClient } from "@prisma/client";
import { roundGrams } from "@/lib/gold/format";

type Db = PrismaClient | Prisma.TransactionClient;

export { withSerializable, InsufficientStockError } from "@/lib/chemicals/ledger";

const MOVEMENT_SIGN: Record<string, 1 | -1> = {
  RECEIPT: 1,
  TRANSFER_IN: 1,
  SALE: -1,
  TRANSFER_OUT: -1,
};

export type GoldBalance = { fine: number; gross: number };

export async function locationBalances(
  db: Db,
  locationIds?: string[],
): Promise<Map<string, GoldBalance>> {
  const balances = new Map<string, GoldBalance>();
  if (locationIds && locationIds.length === 0) return balances;

  const groups = await db.goldMovement.groupBy({
    by: ["locationId", "type"],
    where: locationIds ? { locationId: { in: locationIds } } : undefined,
    _sum: { fineWeight: true, grossWeight: true },
  });

  for (const group of groups) {
    const current = balances.get(group.locationId) ?? { fine: 0, gross: 0 };
    const sign = MOVEMENT_SIGN[group.type] ?? 0;
    balances.set(group.locationId, {
      fine: roundGrams(current.fine + sign * Number(group._sum.fineWeight ?? 0)),
      gross: roundGrams(current.gross + sign * Number(group._sum.grossWeight ?? 0)),
    });
  }
  return balances;
}

export async function locationBalance(db: Db, locationId: string): Promise<GoldBalance> {
  const balances = await locationBalances(db, [locationId]);
  return balances.get(locationId) ?? { fine: 0, gross: 0 };
}

export async function totalCustody(db: Db): Promise<GoldBalance> {
  const groups = await db.goldMovement.groupBy({
    by: ["type"],
    _sum: { fineWeight: true, grossWeight: true },
  });
  let fine = 0;
  let gross = 0;
  for (const group of groups) {
    const sign = MOVEMENT_SIGN[group.type] ?? 0;
    fine += sign * Number(group._sum.fineWeight ?? 0);
    gross += sign * Number(group._sum.grossWeight ?? 0);
  }
  return { fine: roundGrams(fine), gross: roundGrams(gross) };
}

export async function availableFineAt(
  db: Db,
  locationId: string,
  excludeSaleId?: string,
): Promise<number> {
  const balance = await locationBalance(db, locationId);
  const pending = await db.goldSale.groupBy({
    by: ["locationId"],
    where: {
      locationId,
      status: "SUBMITTED",
      ...(excludeSaleId ? { id: { not: excludeSaleId } } : {}),
    },
    _sum: { fineWeight: true },
  });
  const reserved = pending.reduce((sum, row) => sum + Number(row._sum.fineWeight ?? 0), 0);
  return roundGrams(balance.fine - reserved);
}

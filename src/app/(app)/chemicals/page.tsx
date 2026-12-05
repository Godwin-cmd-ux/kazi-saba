import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { expiryState } from "@/lib/chemicals/format";
import { countByDay, recentDayBuckets, seriesStart } from "@/lib/charts";
import {
  ChemicalsOverviewView,
  type ChemicalAttentionItem,
  type ChemicalMovementItem,
  type ChemicalsOverviewData,
} from "@/components/chemicals/overview";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.title };
}

export default async function ChemicalsOverviewPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["chemical.inventory.view"]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const trendBuckets = recentDayBuckets(7, localeKey);
  const trendStart = seriesStart(trendBuckets);

  const [chemicals, batches, pendingReceipts, pendingIssues, pendingAdjustments, recentMovements, movementTrendRows] =
    await Promise.all([
      prisma.chemical.count({ where: { isActive: true } }),
      prisma.chemicalBatch.findMany({
        include: { chemical: true, location: true },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.chemicalReceipt.count({ where: { status: "PENDING" } }),
      prisma.chemicalIssue.count({ where: { status: "PENDING" } }),
      prisma.chemicalAdjustment.count({ where: { status: "PENDING" } }),
      prisma.chemicalMovement.findMany({
        include: {
          chemical: { select: { name: true, code: true, baseUnit: true } },
          batch: { select: { batchNumber: true } },
          createdBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.chemicalMovement.findMany({
        where: { createdAt: { gte: trendStart } },
        select: { createdAt: true },
      }),
    ]);

  const { balances } = await stockSnapshot(
    prisma,
    batches.map((batch) => batch.id),
  );

  const inStock = batches.filter((batch) => (balances.get(batch.id) ?? 0) > 0);
  const lowStock = inStock.filter((batch) => {
    const available = balances.get(batch.id) ?? 0;
    return batch.chemical.reorderLevel !== null && available < Number(batch.chemical.reorderLevel);
  });
  const expiring = inStock.filter((batch) => {
    const state = expiryState(batch.expiryDate);
    return state === "EXPIRED" || state === "EXPIRING";
  });
  const lowIds = new Set(lowStock.map((batch) => batch.id));
  const expiringOnly = expiring.filter((batch) => !lowIds.has(batch.id));

  const attention: ChemicalAttentionItem[] = [...lowStock, ...expiringOnly]
    .slice(0, 6)
    .map((batch) => ({
      batchId: batch.id,
      chemicalName: batch.chemical.name,
      batchNumber: batch.batchNumber,
      locationName: batch.location.name,
      available: balances.get(batch.id) ?? 0,
      baseUnit: batch.chemical.baseUnit,
      belowReorder: lowIds.has(batch.id),
      expiry: expiryState(batch.expiryDate),
    }));

  const movementByDay = countByDay(movementTrendRows, (row) => row.createdAt, trendBuckets);

  const data: ChemicalsOverviewData = {
    chemicals,
    inStock: inStock.length,
    lowStock: lowStock.length,
    expiring: expiring.length,
    pendingReceipts,
    pendingIssues,
    pendingAdjustments,
    stockMix: {
      healthy: Math.max(0, inStock.length - lowStock.length - expiringOnly.length),
      low: lowStock.length,
      expiring: expiringOnly.length,
    },
    movementTrend: trendBuckets.map((bucket, index) => ({
      label: bucket.label,
      value: movementByDay[index],
    })),
    attention,
    recentMovements: recentMovements.map<ChemicalMovementItem>((movement) => ({
      id: movement.id,
      chemicalCode: movement.chemical.code,
      batchNumber: movement.batch.batchNumber,
      type: movement.type,
      createdAt: movement.createdAt.toISOString(),
      createdByName: movement.createdBy?.fullName ?? null,
      quantity: Number(movement.quantity),
      baseUnit: movement.chemical.baseUnit,
      inbound: movement.type === "RECEIPT" || movement.type === "ADJUSTMENT_POSITIVE",
    })),
  };

  return (
    <ChemicalsOverviewView
      t={t}
      localeKey={localeKey}
      data={data}
      can={{
        newReceipt: canDo(user, "chemical.receipts.create"),
        newIssue: canDo(user, "chemical.issues.create"),
        newSale: canDo(user, "chemical.sales.create"),
        newAdjustment: canDo(user, "chemical.adjustments.create"),
        addChemical: canDo(user, "chemical.chemicals.manage"),
      }}
    />
  );
}

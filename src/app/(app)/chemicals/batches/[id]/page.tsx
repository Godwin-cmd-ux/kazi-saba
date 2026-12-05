import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { batchBalance, batchReservations } from "@/lib/chemicals/ledger";
import { expiryState } from "@/lib/chemicals/format";
import {
  ChemicalBatchView,
  type ChemicalBatchDetail,
} from "@/components/chemicals/batch-detail-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.batches.title };
}

export default async function ChemicalBatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.inventory.view"]);
  const printing = query.print === "1";

  const batch = await prisma.chemicalBatch.findUnique({
    where: { id },
    include: {
      chemical: { include: { defaultLocation: { select: { name: true } } } },
      location: { select: { name: true } },
    },
  });
  if (!batch) notFound();

  const [balance, reservations, movements, pendingIssues] = await Promise.all([
    batchBalance(prisma, batch.id),
    batchReservations(prisma, [batch.id]),
    prisma.chemicalMovement.findMany({
      where: { batchId: batch.id },
      include: { createdBy: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: printing ? undefined : 25,
    }),
    prisma.chemicalIssueLine.findMany({
      where: { batchId: batch.id, issue: { status: "PENDING" } },
      include: { issue: { select: { id: true, seq: true, issueDate: true, requestedFor: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const reserved = reservations.get(batch.id) ?? 0;
  const data: ChemicalBatchDetail = {
    id: batch.id,
    batchNumber: batch.batchNumber,
    supplierName: batch.supplierName,
    receivedAt: batch.receivedAt.toISOString(),
    unitCostTzs: batch.unitCostTzs !== null ? batch.unitCostTzs.toString() : null,
    sdsVersion: batch.sdsVersion,
    expiryDate: batch.expiryDate?.toISOString() ?? null,
    expiry: expiryState(batch.expiryDate),
    balance,
    reserved,
    available: Math.max(0, balance - reserved),
    chemical: {
      code: batch.chemical.code,
      name: batch.chemical.name,
      casNumber: batch.chemical.casNumber,
      hazardClass: batch.chemical.hazardClass,
      baseUnit: batch.chemical.baseUnit,
      reorderLevel: batch.chemical.reorderLevel !== null ? batch.chemical.reorderLevel.toString() : null,
      gclaRegistration: batch.chemical.gclaRegistration,
      gclaPermitExpiry: batch.chemical.gclaPermitExpiry?.toISOString() ?? null,
      sdsVersion: batch.chemical.sdsVersion,
      defaultLocationName: batch.chemical.defaultLocation?.name ?? null,
    },
    locationName: batch.location.name,
    movements: movements.map((movement) => ({
      id: movement.id,
      createdAt: movement.createdAt.toISOString(),
      type: movement.type,
      quantity: Number(movement.quantity),
      balanceAfter: Number(movement.balanceAfter),
      createdByName: movement.createdBy?.fullName ?? null,
    })),
    pendingIssues: pendingIssues.map((line) => ({
      id: line.id,
      issueId: line.issue.id,
      requestedFor: line.issue.requestedFor,
      issueDate: line.issue.issueDate.toISOString(),
      quantity: Number(line.quantity),
    })),
  };

  return (
    <ChemicalBatchView
      t={t}
      localeKey={locale === "sw" ? "sw-TZ" : "en-GB"}
      batch={data}
      printing={printing}
      can={{
        issue: canDo(user, "chemical.issues.create"),
        sale: canDo(user, "chemical.sales.create"),
        adjustment: canDo(user, "chemical.adjustments.create"),
      }}
    />
  );
}

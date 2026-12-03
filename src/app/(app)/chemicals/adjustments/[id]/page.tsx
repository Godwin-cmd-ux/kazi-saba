import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdjustmentDetailView } from "@/components/chemicals/adjustment-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { batchBalance } from "@/lib/chemicals/ledger";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.adjustments.title };
}

export default async function AdjustmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.adjustments.view"]);

  const adjustment = await prisma.chemicalAdjustment.findUnique({
    where: { id },
    include: {
      batch: {
        include: {
          chemical: { select: { code: true, name: true, baseUnit: true } },
          location: { select: { name: true } },
        },
      },
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
    },
  });
  if (!adjustment) notFound();

  const balance = await batchBalance(prisma, adjustment.batchId);
  const savedMessage =
    query.saved === "created"
      ? t.chemicals.adjustments.created
      : query.saved === "approved"
        ? t.chemicals.adjustments.approved
        : query.saved === "rejected"
          ? t.chemicals.adjustments.rejected
          : null;
  const isPending = adjustment.status === "PENDING";
  const isRequester = adjustment.requestedById === user.id;
  const canDecide =
    isPending && (!isRequester || canBypassMakerChecker(user)) && canDo(user, "chemical.adjustments.approve");

  return (
    <AdjustmentDetailView
      t={t}
      locale={locale}
      savedMessage={savedMessage}
      canDecide={canDecide}
      isRequester={isRequester}
      initialAdjustment={{
        id: adjustment.id,
        seq: adjustment.seq,
        adjustmentDate: adjustment.adjustmentDate.toISOString(),
        batchId: adjustment.batchId,
        batchNumber: adjustment.batch.batchNumber,
        chemicalCode: adjustment.batch.chemical.code,
        chemicalName: adjustment.batch.chemical.name,
        baseUnit: adjustment.batch.chemical.baseUnit,
        locationName: adjustment.batch.location.name,
        type: adjustment.type,
        quantity: String(adjustment.quantity),
        reason: adjustment.reason,
        status: adjustment.status,
        requestedByName: adjustment.requestedBy.fullName,
        decidedByName: adjustment.decidedBy?.fullName ?? null,
        decidedAt: adjustment.decidedAt?.toISOString() ?? null,
        decisionNote: adjustment.decisionNote,
        balance,
      }}
    />
  );
}

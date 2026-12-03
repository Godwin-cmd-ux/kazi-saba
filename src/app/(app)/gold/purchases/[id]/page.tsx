import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PurchaseDetailView, type PurchaseDetailRow } from "@/components/gold/purchase-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.purchases.title };
}

export default async function PurchaseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["gold.purchases.view"]);

  const purchase = await prisma.goldPurchase.findUnique({
    where: { id },
    include: {
      kyc: { select: { id: true, seq: true, legalName: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      receivedBy: { select: { fullName: true } },
      custodyLocation: { select: { name: true, code: true } },
      lot: { select: { seq: true, receivedAt: true } },
    },
  });
  if (!purchase) notFound();

  const p = t.gold.purchases;
  const savedMessage =
    query.saved === "created"
      ? p.created
      : query.saved === "approved"
        ? p.savedApproved
        : query.saved === "rejected"
          ? p.savedRejected
          : query.saved === "received"
            ? p.savedReceived
            : null;

  const clearance = await sourceClearance(prisma, "gold_purchase", purchase.id);
  const canReceive = canDo(user, "gold.purchases.receive");
  const locations = canReceive
    ? await prisma.location.findMany({
        where: { department: { code: "GOLD" } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      })
    : [];

  const viewPurchase: PurchaseDetailRow = {
    id: purchase.id,
    seq: purchase.seq,
    purchaseDate: purchase.purchaseDate.toISOString(),
    kycId: purchase.kyc.id,
    kycSeq: purchase.kyc.seq,
    sellerName: purchase.kyc.legalName,
    grossWeight: Number(purchase.grossWeight),
    purity: Number(purchase.purity),
    fineWeight: Number(purchase.fineWeight),
    unitPriceTzs: Number(purchase.unitPriceTzs),
    grossValue: Number(purchase.grossValue),
    deductions: Number(purchase.deductions),
    netPayable: Number(purchase.netPayable),
    paymentMethod: purchase.paymentMethod,
    paymentReference: purchase.paymentReference,
    notes: purchase.notes,
    status: purchase.status,
    createdByName: purchase.createdBy.fullName,
    approvedByName: purchase.approvedBy?.fullName ?? null,
    receivedByName: purchase.receivedBy?.fullName ?? null,
    custodyLocationName: purchase.custodyLocation?.name ?? null,
    lotSeq: purchase.lot?.seq ?? null,
    receivedAt: purchase.receivedAt?.toISOString() ?? null,
    custodyNote: purchase.custodyNote,
  };

  return (
    <PurchaseDetailView
      t={t}
      locale={locale}
      initialPurchase={viewPurchase}
      initialClearance={clearance}
      initialLocations={locations}
      canOpenClearance={canDo(user, "finance.clearance.view")}
      canReceivePermission={canReceive}
      savedMessage={savedMessage}
    />
  );
}

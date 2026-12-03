import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SaleDetailView, type SaleDetailRow } from "@/components/gold/sale-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.sales.title };
}

export default async function SaleDetailPage({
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
  assertPageAccess(user, ["gold.sales.view"]);

  const sale = await prisma.goldSale.findUnique({
    where: { id },
    include: {
      location: { select: { name: true, code: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
    },
  });
  if (!sale) notFound();

  const s = t.gold.sales;
  const savedMessage =
    query.saved === "created"
      ? s.created
      : query.saved === "approved"
        ? s.savedApproved
        : query.saved === "rejected"
          ? s.savedRejected
          : null;
  const clearance = await sourceClearance(prisma, "gold_sale", sale.id);

  const viewSale: SaleDetailRow = {
    id: sale.id,
    seq: sale.seq,
    saleDate: sale.saleDate.toISOString(),
    buyerName: sale.buyerName,
    buyerContact: sale.buyerContact,
    locationId: sale.locationId,
    locationName: sale.location.name,
    locationCode: sale.location.code,
    grossWeight: Number(sale.grossWeight),
    purity: Number(sale.purity),
    fineWeight: Number(sale.fineWeight),
    unitPriceTzs: Number(sale.unitPriceTzs),
    totalTzs: Number(sale.totalTzs),
    paymentMethod: sale.paymentMethod,
    paymentReference: sale.paymentReference,
    notes: sale.notes,
    status: sale.status,
    createdByName: sale.createdBy.fullName,
    approvedByName: sale.approvedBy?.fullName ?? null,
  };

  return (
    <SaleDetailView
      t={t}
      locale={locale}
      initialSale={viewSale}
      initialClearance={clearance}
      canOpenClearance={canDo(user, "finance.clearance.view")}
      savedMessage={savedMessage}
    />
  );
}

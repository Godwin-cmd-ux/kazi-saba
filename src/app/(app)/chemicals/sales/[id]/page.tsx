import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SaleDetailView } from "@/components/chemicals/sale-detail-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { sourceClearance } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.sales.title };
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
  assertPageAccess(user, ["chemical.sales.view"]);

  const sale = await prisma.chemicalSale.findUnique({
    where: { id },
    include: {
      batch: {
        include: {
          chemical: { select: { code: true, name: true, baseUnit: true } },
          location: { select: { name: true } },
        },
      },
      createdBy: { select: { fullName: true } },
    },
  });
  if (!sale) notFound();
  const clearance = await sourceClearance(prisma, "chemical_sale", sale.id);

  return (
    <SaleDetailView
      t={t}
      locale={locale}
      savedMessage={query.saved === "created" ? t.chemicals.sales.created : null}
      clearance={clearance}
      canOpenClearance={canDo(user, "finance.clearance.view")}
      initialSale={{
        id: sale.id,
        seq: sale.seq,
        saleDate: sale.saleDate.toISOString(),
        customerName: sale.customerName,
        customerContact: sale.customerContact,
        batchId: sale.batchId,
        batchNumber: sale.batch.batchNumber,
        chemicalCode: sale.batch.chemical.code,
        chemicalName: sale.batch.chemical.name,
        baseUnit: sale.batch.chemical.baseUnit,
        locationName: sale.batch.location.name,
        quantity: String(sale.quantity),
        unitPriceTzs: String(sale.unitPriceTzs),
        status: sale.status,
        notes: sale.notes,
        createdByName: sale.createdBy.fullName,
        createdAt: sale.createdAt.toISOString(),
      }}
    />
  );
}

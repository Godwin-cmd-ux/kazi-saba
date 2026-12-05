import type { Metadata } from "next";
import { SalesView } from "@/components/chemicals/sales-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.sales.title };
}

const PAGE_SIZE = 12;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["chemical.sales.view"]);

  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);

  const [sales, total] = await Promise.all([
    prisma.chemicalSale.findMany({
      include: {
        batch: { include: { chemical: { select: { code: true, name: true, baseUnit: true } } } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.chemicalSale.count(),
  ]);

  return (
    <SalesView
      t={t}
      locale={locale}
      initialTotal={total}
      initialPage={page}
      printMode={printing}
      canCreate={canDo(user, "chemical.sales.create")}
      initialRows={sales.map((sale) => ({
        id: sale.id,
        seq: sale.seq,
        saleDate: sale.saleDate.toISOString(),
        customerName: sale.customerName,
        createdByName: sale.createdBy.fullName,
        chemicalCode: sale.batch.chemical.code,
        chemicalName: sale.batch.chemical.name,
        batchNumber: sale.batch.batchNumber,
        baseUnit: sale.batch.chemical.baseUnit,
        quantity: String(sale.quantity),
        unitPriceTzs: String(sale.unitPriceTzs),
        status: sale.status,
        createdAt: sale.createdAt.toISOString(),
      }))}
    />
  );
}

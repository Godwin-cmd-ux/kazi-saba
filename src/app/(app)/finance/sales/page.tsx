import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { SalesView, type SaleRow } from "@/components/finance/sales-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.sales.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "POSTED", "REJECTED"] as const;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.sales.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const where: Prisma.FinanceSaleWhereInput = statusParam ? { status: statusParam } : {};

  const [sales, total] = await Promise.all([
    prisma.financeSale.findMany({
      where,
      include: { createdBy: { select: { fullName: true } }, _count: { select: { lines: true } } },
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.financeSale.count({ where }),
  ]);

  const rows: SaleRow[] = sales.map((sale) => ({
    id: sale.id,
    seq: sale.seq,
    saleDate: sale.saleDate.toISOString(),
    customerName: sale.customerName,
    creatorName: sale.createdBy?.fullName ?? null,
    lineCount: sale._count.lines,
    total: sale.total.toString(),
    paidAmount: sale.paidAmount.toString(),
    status: sale.status,
  }));

  return (
    <SalesView
      t={t}
      locale={locale}
      initialSales={rows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      canCreate={canDo(user, "finance.sales.create")}
      printMode={printing}
    />
  );
}

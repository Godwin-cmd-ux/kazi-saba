import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { SalesView, type SaleListRow } from "@/components/gold/sales-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.sales.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED"] as const;

export default async function SalesListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.sales.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);

  const where: Prisma.GoldSaleWhereInput = statusParam ? { status: statusParam } : {};
  const [rows, total] = await Promise.all([
    prisma.goldSale.findMany({
      where,
      include: { location: { select: { name: true } } },
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.goldSale.count({ where }),
  ]);

  const viewRows: SaleListRow[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    saleDate: row.saleDate.toISOString(),
    buyerName: row.buyerName,
    locationName: row.location.name,
    fineWeight: Number(row.fineWeight),
    totalTzs: Number(row.totalTzs),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <SalesView
      t={t}
      locale={locale}
      canCreate={canDo(user, "gold.sales.create")}
      initialRows={viewRows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
    />
  );
}

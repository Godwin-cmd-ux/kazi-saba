import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { PurchasesView, type PurchaseListRow } from "@/components/gold/purchases-view";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.purchases.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "RECEIVED"] as const;

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.purchases.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);

  const where: Prisma.GoldPurchaseWhereInput = statusParam ? { status: statusParam } : {};
  const [rows, total] = await Promise.all([
    prisma.goldPurchase.findMany({
      where,
      include: { kyc: { select: { legalName: true } } },
      orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.goldPurchase.count({ where }),
  ]);

  const viewRows: PurchaseListRow[] = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    purchaseDate: row.purchaseDate.toISOString(),
    sellerName: row.kyc.legalName,
    grossWeight: Number(row.grossWeight),
    fineWeight: Number(row.fineWeight),
    unitPriceTzs: Number(row.unitPriceTzs),
    netPayable: Number(row.netPayable),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <PurchasesView
      t={t}
      locale={locale}
      canCreate={canDo(user, "gold.purchases.create")}
      initialRows={viewRows}
      initialTotal={total}
      initialPage={page}
      initialStatus={statusParam ?? ""}
      printMode={printing}
    />
  );
}

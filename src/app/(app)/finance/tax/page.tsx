import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { toAmount } from "@/lib/finance/format";
import { COMPANY_TAX_TYPES, parseTaxDate } from "@/lib/finance/tax";
import { TaxView, type TaxRow } from "@/components/finance/tax-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.tax.title };
}

const PAGE_SIZE = 15;
const STATUSES = ["DRAFT", "ESTIMATED", "ASSESSED", "PAID"] as const;

export default async function CompanyTaxPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; status?: string; from?: string; to?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.tax.view"]);

  const typeParam = COMPANY_TAX_TYPES.includes(params.type as (typeof COMPANY_TAX_TYPES)[number])
    ? (params.type as (typeof COMPANY_TAX_TYPES)[number])
    : undefined;
  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const fromDate = params.from ? parseTaxDate(params.from) : null;
  const toDate = params.to ? parseTaxDate(params.to) : null;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const where: Prisma.CompanyTaxCalculationWhereInput = {
    ...(typeParam ? { taxType: typeParam } : {}),
    ...(statusParam ? { status: statusParam } : {}),
    ...(fromDate ? { periodEnd: { gte: fromDate } } : {}),
    ...(toDate ? { periodStart: { lte: toDate } } : {}),
  };

  const [calculations, total] = await Promise.all([
    prisma.companyTaxCalculation.findMany({
      where,
      orderBy: [{ periodEnd: "desc" }, { seq: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.companyTaxCalculation.count({ where }),
  ]);

  const rows: TaxRow[] = calculations.map((calculation) => ({
    id: calculation.id,
    seq: calculation.seq,
    createdAt: calculation.createdAt.toISOString(),
    taxType: calculation.taxType,
    periodStart: calculation.periodStart.toISOString().slice(0, 10),
    periodEnd: calculation.periodEnd.toISOString().slice(0, 10),
    status: calculation.status,
    estimatedAmount: String(toAmount(calculation.estimatedAmount)),
    assessedAmount:
      calculation.assessedAmount === null ? null : String(toAmount(calculation.assessedAmount)),
    paidAmount: String(toAmount(calculation.paidAmount)),
  }));

  return (
    <TaxView
      t={t}
      locale={locale}
      localeKey={localeKey}
      initialRows={rows}
      initialTotal={total}
      initialPage={page}
      filters={{
        type: typeParam ?? "",
        status: statusParam ?? "",
        from: fromDate ? (params.from ?? "") : "",
        to: toDate ? (params.to ?? "") : "",
      }}
      canCreate={canDo(user, "finance.tax.create")}
      printMode={printing}
    />
  );
}

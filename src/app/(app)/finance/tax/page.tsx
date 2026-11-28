import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { toAmount } from "@/lib/finance/format";
import {
  COMPANY_TAX_TYPES,
  calculationOutstanding,
  companyTaxReference,
  parseTaxDate,
  taxStatusKey,
} from "@/lib/finance/tax";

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

  const copy = t.finance.tax;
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

  const [calculations, total, totals] = await Promise.all([
    prisma.companyTaxCalculation.findMany({
      where,
      include: { createdBy: { select: { fullName: true } } },
      orderBy: [{ periodEnd: "desc" }, { seq: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.companyTaxCalculation.count({ where }),
    prisma.companyTaxCalculation.aggregate({
      where,
      _sum: { estimatedAmount: true, assessedAmount: true, paidAmount: true },
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const estimated = toAmount(totals._sum.estimatedAmount ?? 0);
  const assessed = toAmount(totals._sum.assessedAmount ?? 0);
  const paid = toAmount(totals._sum.paidAmount ?? 0);
  const outstanding = Math.max(0, assessed - paid);
  const reportPeriod = params.from || params.to
    ? `${copy.fromPeriod}: ${params.from ?? "—"} — ${copy.toPeriod}: ${params.to ?? "—"}`
    : locale === "sw" ? "Kipindi: Zote" : "Period: All periods";
  const filters = [
    ...(typeParam ? [`${copy.taxType}: ${copy.types[typeParam]}`] : []),
    ...(statusParam ? [`${t.finance.common.status}: ${copy.statuses[statusParam]}`] : []),
    ...(params.from && fromDate ? [`${copy.fromPeriod}: ${params.from}`] : []),
    ...(params.to && toDate ? [`${copy.toPeriod}: ${params.to}`] : []),
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={copy.title} period={reportPeriod} filters={filters} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={copy.title}
          description={copy.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "finance.tax.create") ? (
                <Link href="/finance/tax/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {copy.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: copy.totalEstimated, value: estimated, tone: "text-navy" },
          { label: copy.totalAssessed, value: assessed, tone: "text-navy" },
          { label: copy.totalPaid, value: paid, tone: "text-success" },
          { label: copy.totalOutstanding, value: outstanding, tone: outstanding > 0.005 ? "text-danger" : "text-navy" },
        ].map((item) => (
          <section key={item.label} className="card p-4 sm:p-5">
            <p className="text-[12px] font-medium text-muted">{item.label}</p>
            <p className={`mt-1.5 text-[20px] font-bold leading-none tabular-nums ${item.tone}`}>{formatTzs(item.value)}</p>
          </section>
        ))}
      </div>

      <form method="get" className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end">
        <Select name="type" defaultValue={typeParam ?? ""} aria-label={copy.taxType}>
          <option value="">{copy.allTypes}</option>
          {COMPANY_TAX_TYPES.map((type) => <option key={type} value={type}>{copy.types[type]}</option>)}
        </Select>
        <Select name="status" defaultValue={statusParam ?? ""} aria-label={t.finance.common.status}>
          <option value="">{copy.allStatuses}</option>
          {STATUSES.map((status) => <option key={status} value={status}>{copy.statuses[status]}</option>)}
        </Select>
        <Input name="from" type="date" defaultValue={params.from ?? ""} aria-label={copy.fromPeriod} />
        <Input name="to" type="date" defaultValue={params.to ?? ""} aria-label={copy.toPeriod} />
        <div className="flex gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
          <Link href="/finance/tax" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
        </div>
      </form>

      <div className="flex flex-wrap gap-2 print-hidden">
        <Link href="/finance/tax/rules" className={buttonClasses({ variant: "secondary" })}>{copy.rules}</Link>
        <Link href="/finance/tax/settings" className={buttonClasses({ variant: "secondary" })}>{copy.settings}</Link>
      </div>

      <section className="card overflow-hidden">
        {calculations.length === 0 ? (
          <EmptyState icon={ReceiptText} title={copy.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1080px]">
                <thead>
                  <tr>
                    <Th>{copy.reference}</Th>
                    <Th>{copy.taxType}</Th>
                    <Th>{copy.periodStart} — {copy.periodEnd}</Th>
                    <Th align="right">{copy.estimatedAmount}</Th>
                    <Th align="right">{copy.assessedAmount}</Th>
                    <Th align="right">{copy.paidAmount}</Th>
                    <Th align="right">{copy.balance}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {calculations.map((calculation) => {
                    const balance = calculationOutstanding(calculation.assessedAmount === null ? null : toAmount(calculation.assessedAmount), toAmount(calculation.paidAmount));
                    return (
                      <Tr key={calculation.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link href={`/finance/tax/${calculation.id}`} className="font-semibold text-navy hover:underline">
                            {companyTaxReference(calculation.createdAt, calculation.seq)}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap font-medium">{copy.types[calculation.taxType as keyof typeof copy.types] ?? calculation.taxType}</Td>
                        <Td className="whitespace-nowrap text-muted">{formatDay(calculation.periodStart, localeKey)} — {formatDay(calculation.periodEnd, localeKey)}</Td>
                        <Td align="right" className="font-semibold tabular-nums">{formatTzs(calculation.estimatedAmount)}</Td>
                        <Td align="right" className="tabular-nums">{calculation.assessedAmount === null ? "—" : formatTzs(calculation.assessedAmount)}</Td>
                        <Td align="right" className="tabular-nums text-success">{formatTzs(calculation.paidAmount)}</Td>
                        <Td align="right" className={`font-semibold tabular-nums ${balance > 0.005 ? "text-danger" : "text-muted"}`}>{formatTzs(balance)}</Td>
                        <Td><StatusBadge status={taxStatusKey(calculation.status)} label={copy.statuses[calculation.status]} /></Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-line md:hidden print:hidden">
              {calculations.map((calculation) => {
                const balance = calculationOutstanding(calculation.assessedAmount === null ? null : toAmount(calculation.assessedAmount), toAmount(calculation.paidAmount));
                return (
                  <li key={calculation.id} className="space-y-3 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/finance/tax/${calculation.id}`} className="block truncate font-mono text-[11px] font-semibold text-navy">
                          {companyTaxReference(calculation.createdAt, calculation.seq)}
                        </Link>
                        <p className="mt-1 text-[12px] font-semibold text-ink">{copy.types[calculation.taxType as keyof typeof copy.types] ?? calculation.taxType}</p>
                      </div>
                      <StatusBadge status={taxStatusKey(calculation.status)} label={copy.statuses[calculation.status]} />
                    </div>
                    <p className="text-[11.5px] text-muted">{formatDay(calculation.periodStart, localeKey)} — {formatDay(calculation.periodEnd, localeKey)}</p>
                    <div className="grid grid-cols-2 gap-2 text-[12px]">
                      <span className="text-muted">{copy.estimatedAmount}</span>
                      <span className="text-right font-semibold text-navy">{formatTzs(calculation.estimatedAmount)}</span>
                      <span className="text-muted">{copy.balance}</span>
                      <span className={`text-right font-semibold ${balance > 0.005 ? "text-danger" : "text-muted"}`}>{formatTzs(balance)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="print-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/finance/tax"
                params={{ type: typeParam, status: statusParam, from: params.from, to: params.to }}
                previousLabel={t.common.previous}
                nextLabel={t.common.next}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

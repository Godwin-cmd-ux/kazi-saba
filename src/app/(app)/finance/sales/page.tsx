import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileText, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { financeStatusKey, invoiceNumber, toAmount } from "@/lib/finance/format";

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
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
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
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.sales.title}
        filters={statusParam ? [t.finance.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.sales.title}
          description={t.finance.sales.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "finance.sales.create") ? (
                <Link href="/finance/sales/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.sales.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select
          name="status"
          defaultValue={statusParam ?? ""}
          className="sm:w-56"
          aria-label={t.finance.common.filterStatus}
        >
          <option value="">{t.finance.common.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.finance.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/finance/sales" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.finance.sales.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {sales.length === 0 ? (
          <EmptyState icon={FileText} title={t.finance.sales.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.sales.number}</Th>
                    <Th>{t.finance.sales.saleDate}</Th>
                    <Th>{t.finance.common.customer}</Th>
                    <Th align="right">{t.finance.sales.linesTitle}</Th>
                    <Th align="right">{t.finance.sales.total}</Th>
                    <Th align="right">{t.finance.sales.outstanding}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => {
                    const outstanding = Math.max(0, toAmount(sale.total) - toAmount(sale.paidAmount));
                    return (
                      <Tr key={sale.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link
                            href={`/finance/sales/${sale.id}`}
                            className="hover:text-orange-700 hover:underline"
                          >
                            {invoiceNumber(sale.seq, sale.saleDate)}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap text-muted">{formatDay(sale.saleDate, localeKey)}</Td>
                        <Td>
                          <Link
                            href={`/finance/sales/${sale.id}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {sale.customerName}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-muted">{sale.createdBy.fullName}</p>
                        </Td>
                        <Td align="right" className="text-muted">
                          {sale._count.lines}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatTzs(sale.total)}
                        </Td>
                        <Td align="right" className={outstanding > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                          {formatTzs(outstanding)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={financeStatusKey(sale.status)}
                            label={t.finance.statuses[sale.status]}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {sales.map((sale) => {
                const outstanding = Math.max(0, toAmount(sale.total) - toAmount(sale.paidAmount));
                return (
                  <li key={sale.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/finance/sales/${sale.id}`}
                          className="truncate text-[13.5px] font-semibold text-navy"
                        >
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {invoiceNumber(sale.seq, sale.saleDate)} · {formatDay(sale.saleDate, localeKey)}
                        </p>
                      </div>
                      <StatusBadge
                        status={financeStatusKey(sale.status)}
                        label={t.finance.statuses[sale.status]}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[12px]">
                      <span
                        className={outstanding > 0.005 ? "font-semibold text-danger" : "text-muted"}
                      >
                        {t.finance.sales.outstanding}: {formatTzs(outstanding)}
                      </span>
                      <span className="font-semibold tabular-nums text-navy">{formatTzs(sale.total)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="print-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/finance/sales"
                params={{ status: statusParam }}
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

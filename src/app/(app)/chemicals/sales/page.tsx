import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { formatQty, saleNumber } from "@/lib/chemicals/format";
import { financeStatusKey } from "@/lib/finance/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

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
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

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

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.chemicals.sales.title} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.chemicals.eyebrow}
          title={t.chemicals.sales.title}
          description={t.chemicals.sales.body}
          backHref="/chemicals"
          backLabel={t.chemicals.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "chemical.sales.create") ? (
                <Link href="/chemicals/sales/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.chemicals.sales.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.chemicals.sales.title}
          </p>
        </div>

        {sales.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.chemicals.sales.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.sales.number}</Th>
                    <Th>{t.chemicals.sales.date}</Th>
                    <Th>{t.chemicals.sales.customer}</Th>
                    <Th>{t.chemicals.sales.batch}</Th>
                    <Th align="right">{t.chemicals.sales.quantity}</Th>
                    <Th align="right">{t.chemicals.sales.unitPrice}</Th>
                    <Th align="right">{t.chemicals.sales.total}</Th>
                    <Th>{t.chemicals.sales.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <Tr key={sale.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/sales/${sale.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {saleNumber(sale.seq, sale.saleDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(sale.saleDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/chemicals/sales/${sale.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{sale.createdBy.fullName}</p>
                      </Td>
                      <Td className="text-muted">
                        <span className="font-semibold text-ink">{sale.batch.chemical.name}</span>
                        <p className="mt-0.5 font-mono text-[10.5px]">{sale.batch.batchNumber}</p>
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatQty(sale.quantity, localeKey)} {t.chemicals.units[sale.batch.chemical.baseUnit]}
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatTzs(sale.unitPriceTzs)}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
                      </Td>
                      <Td><StatusBadge status={financeStatusKey(sale.status)} label={t.finance.statuses[sale.status]} /></Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {sales.map((sale) => (
                <li key={sale.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/sales/${sale.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {sale.customerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {saleNumber(sale.seq, sale.saleDate)} · {formatDay(sale.saleDate, localeKey)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-[13px] font-bold tabular-nums text-navy">
                        {formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
                      </span>
                      <StatusBadge status={financeStatusKey(sale.status)} label={t.finance.statuses[sale.status]} />
                    </div>
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {sale.batch.chemical.code} · {sale.batch.batchNumber} ·{" "}
                    {formatQty(sale.quantity, localeKey)} {t.chemicals.units[sale.batch.chemical.baseUnit]}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="print-hidden">
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/chemicals/sales"
            params={{ page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, saleNumber } from "@/lib/gold/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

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
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const s = t.gold.sales;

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
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1150px] space-y-5">
      <ReportPrintHeader
        title={s.title}
        filters={statusParam ? [s.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.gold.eyebrow}
          title={s.title}
          description={s.body}
          backHref="/gold"
          backLabel={t.gold.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "gold.sales.create") ? (
                <Link href="/gold/sales/new" className={buttonClasses()}>
                  {s.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={s.filterStatus}>
          <option value="">{s.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {s.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/sales" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {s.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Scale} title={s.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1040px]">
                <thead>
                  <tr>
                    <Th>{s.number}</Th>
                    <Th>{s.buyer}</Th>
                    <Th>{s.date}</Th>
                    <Th>{s.location}</Th>
                    <Th align="right">{s.fineWeight}</Th>
                    <Th align="right">{s.total}</Th>
                    <Th>{s.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link href={`/gold/sales/${row.id}`} className="hover:text-orange-700 hover:underline">
                          {saleNumber(row.seq, row.saleDate)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/gold/sales/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.buyerName}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(row.saleDate, localeKey)}</Td>
                      <Td className="text-muted">{row.location.name}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatGrams(row.fineWeight, localeKey)} g
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(row.totalTzs)}
                      </Td>
                      <Td>
                        <StatusBadge status={goldStatusKey(row.status)} label={s.statuses[row.status]} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {rows.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/gold/sales/${row.id}`} className="truncate text-[13.5px] font-semibold text-navy">
                        {row.buyerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {saleNumber(row.seq, row.saleDate)} · {formatDay(row.saleDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={goldStatusKey(row.status)} label={s.statuses[row.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {formatGrams(row.fineWeight, localeKey)} g · {formatTzs(row.totalTzs)}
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
            basePath="/gold/sales"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
      </section>
    </div>
  );
}

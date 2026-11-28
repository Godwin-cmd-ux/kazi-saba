import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Coins } from "lucide-react";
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
import { formatGrams, goldStatusKey, purchaseNumber } from "@/lib/gold/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";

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
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const p = t.gold.purchases;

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
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1150px] space-y-5">
      <ReportPrintHeader
        title={p.title}
        filters={statusParam ? [p.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.gold.eyebrow}
          title={p.title}
          description={p.body}
          backHref="/gold"
          backLabel={t.gold.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "gold.purchases.create") ? (
                <Link href="/gold/purchases/new" className={buttonClasses()}>
                  {p.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form method="get" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={p.filterStatus}>
          <option value="">{p.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {p.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/purchases" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {p.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Coins} title={p.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1040px]">
                <thead>
                  <tr>
                    <Th>{p.number}</Th>
                    <Th>{p.seller}</Th>
                    <Th>{p.date}</Th>
                    <Th align="right">{p.fineWeight}</Th>
                    <Th align="right">{p.unitPrice}</Th>
                    <Th align="right">{p.netPayable}</Th>
                    <Th>{p.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/gold/purchases/${row.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {purchaseNumber(row.seq, row.purchaseDate)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/gold/purchases/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.kyc.legalName}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(row.purchaseDate, localeKey)}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatGrams(row.fineWeight, localeKey)} g
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatTzs(row.unitPriceTzs)}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(row.netPayable)}
                      </Td>
                      <Td>
                        <StatusBadge status={goldStatusKey(row.status)} label={p.statuses[row.status]} />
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
                      <Link
                        href={`/gold/purchases/${row.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {row.kyc.legalName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {purchaseNumber(row.seq, row.purchaseDate)} · {formatDay(row.purchaseDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={goldStatusKey(row.status)} label={p.statuses[row.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {formatGrams(row.fineWeight, localeKey)} g · {formatTzs(row.netPayable)}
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
            basePath="/gold/purchases"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        </div>
      </section>
    </div>
  );
}

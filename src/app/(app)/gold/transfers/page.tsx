import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRightLeft } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, transferNumber } from "@/lib/gold/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.transfers.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["IN_TRANSIT", "RECEIVED"] as const;

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["gold.transfers.view"]);
  const printing = params.print === "1";

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const tr = t.gold.transfers;

  const where: Prisma.GoldTransferWhereInput = statusParam ? { status: statusParam } : {};
  const [rows, total] = await Promise.all([
    prisma.goldTransfer.findMany({
      where,
      include: {
        fromLocation: { select: { name: true } },
        toLocation: { select: { name: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }],
      skip: printing ? 0 : (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.goldTransfer.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1150px] space-y-5">
      <ReportPageHeader
        printTitle={tr.title}
        printLabel={t.common.print}
        printFilters={statusParam ? [`${tr.filterStatus}: ${tr.statuses[statusParam]}`] : []}
        eyebrow={t.gold.eyebrow}
        title={tr.title}
        description={tr.body}
        backHref="/gold"
        backLabel={t.gold.back}
        actions={
          canDo(user, "gold.transfers.create") ? (
            <Link href="/gold/transfers/new" className={buttonClasses()}>
              {tr.new}
            </Link>
          ) : null
        }
      />

      <form method="get" className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Select name="status" defaultValue={statusParam ?? ""} className="sm:w-56" aria-label={tr.filterStatus}>
          <option value="">{tr.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {tr.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/transfers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {tr.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={tr.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{tr.number}</Th>
                    <Th>{tr.date}</Th>
                    <Th>{tr.from}</Th>
                    <Th>{tr.to}</Th>
                    <Th align="right">{tr.fineWeight}</Th>
                    <Th>{tr.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/gold/transfers/${row.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {transferNumber(row.seq, row.transferDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(row.transferDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/gold/transfers/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.fromLocation.name}
                        </Link>
                      </Td>
                      <Td className="text-muted">{row.toLocation.name}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatGrams(row.fineWeight, localeKey)} g
                      </Td>
                      <Td>
                        <StatusBadge status={goldStatusKey(row.status)} label={tr.statuses[row.status]} />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/gold/transfers/${row.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {row.fromLocation.name} → {row.toLocation.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {transferNumber(row.seq, row.transferDate)} · {formatDay(row.transferDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge status={goldStatusKey(row.status)} label={tr.statuses[row.status]} />
                  </div>
                  <p className="mt-2 text-[11.5px] font-semibold text-navy">
                    {formatGrams(row.fineWeight, localeKey)} g
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printing ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/gold/transfers"
            params={{ status: statusParam ?? "", page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}

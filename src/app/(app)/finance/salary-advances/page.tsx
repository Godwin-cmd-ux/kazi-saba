import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Banknote, Plus } from "lucide-react";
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
import { employeeNumber, formatDay, formatTzs } from "@/lib/hr/format";
import { salaryAdvanceBalances } from "@/lib/finance/ledger";
import { actualSalaryAdvanceOutstanding } from "@/lib/finance/visibility";
import { financeStatusKey, salaryAdvanceNumber } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.salaryAdvances.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "PAID", "CLOSED", "REJECTED"] as const;

export default async function SalaryAdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.salary_advances.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.SalaryAdvanceWhereInput = statusParam ? { status: statusParam } : {};

  const [advances, total] = await Promise.all([
    prisma.salaryAdvance.findMany({
      where,
      include: {
        employee: { select: { fullName: true, seq: true } },
      },
      orderBy: [{ requestDate: "desc" }, { seq: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.salaryAdvance.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const balances = await salaryAdvanceBalances(
    prisma,
    advances.filter((advance) => advance.status === "PAID" || advance.status === "CLOSED").map((advance) => advance.id),
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.salaryAdvances.title}
        filters={statusParam ? [t.finance.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.salaryAdvances.title}
          description={t.finance.salaryAdvances.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "finance.salary_advances.create") ? (
                <Link href="/finance/salary-advances/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.salaryAdvances.new}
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
          <Link href="/finance/salary-advances" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.finance.salaryAdvances.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {advances.length === 0 ? (
          <EmptyState icon={Banknote} title={t.finance.salaryAdvances.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[960px]">
                <thead>
                  <tr>
                    <Th>{t.finance.salaryAdvances.number}</Th>
                    <Th>{t.finance.salaryAdvances.employee}</Th>
                    <Th>{t.finance.salaryAdvances.requestDate}</Th>
                    <Th align="right">{t.finance.salaryAdvances.recoveryMonths}</Th>
                    <Th align="right">{t.finance.salaryAdvances.amount}</Th>
                    <Th align="right">{t.finance.salaryAdvances.outstanding}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {advances.map((advance) => {
                    const balance = actualSalaryAdvanceOutstanding(
                      advance.status,
                      balances.get(advance.id),
                    );
                    return (
                      <Tr key={advance.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link
                            href={`/finance/salary-advances/${advance.id}`}
                            className="hover:text-orange-700 hover:underline"
                          >
                            {salaryAdvanceNumber(advance.seq, advance.requestDate)}
                          </Link>
                        </Td>
                        <Td>
                          <Link
                            href={`/finance/salary-advances/${advance.id}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {advance.employee.fullName}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">{employeeNumber(advance.employee.seq)}</p>
                        </Td>
                        <Td className="whitespace-nowrap text-muted">{formatDay(advance.requestDate, localeKey)}</Td>
                        <Td align="right" className="text-muted">{advance.recoveryMonths}</Td>
                        <Td align="right" className="font-semibold text-navy">{formatTzs(advance.amount)}</Td>
                        <Td align="right" className={balance > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                          {formatTzs(balance)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={financeStatusKey(advance.status)}
                            label={t.finance.statuses[advance.status]}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {advances.map((advance) => {
                const balance = actualSalaryAdvanceOutstanding(
                  advance.status,
                  balances.get(advance.id),
                );
                return (
                <li key={advance.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/finance/salary-advances/${advance.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {advance.employee.fullName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {salaryAdvanceNumber(advance.seq, advance.requestDate)} ·{" "}
                        {formatDay(advance.requestDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={financeStatusKey(advance.status)}
                      label={t.finance.statuses[advance.status]}
                    />
                  </div>
                  <div className="mt-2 space-y-1 text-right">
                    <p className="text-[12.5px] font-semibold tabular-nums text-navy">
                      {formatTzs(advance.amount)}
                    </p>
                    <p
                      className={`text-[11.5px] font-semibold tabular-nums ${
                        balance > 0.005 ? "text-danger" : "text-muted"
                      }`}
                    >
                      {t.finance.salaryAdvances.outstanding}: {formatTzs(balance)}
                    </p>
                  </div>
                </li>
                );
              })}
            </ul>

            <div className="print-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/finance/salary-advances"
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

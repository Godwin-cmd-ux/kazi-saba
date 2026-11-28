import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus, ReceiptText } from "lucide-react";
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
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.expenses.title };
}

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "PAID", "REJECTED"] as const;

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; print?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.expenses.view"]);

  const statusParam = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : undefined;
  const printing = params.print === "1";
  const page = printing ? 1 : Math.max(1, Number(params.page) || 1);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const where: Prisma.ExpenseWhereInput = statusParam ? { status: statusParam } : {};

  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: {
        department: { select: { name: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: printing ? undefined : PAGE_SIZE,
    }),
    prisma.expense.count({ where }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.expenses.title}
        filters={statusParam ? [t.finance.statuses[statusParam]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.expenses.title}
          description={t.finance.expenses.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canDo(user, "finance.expenses.create") ? (
                <Link href="/finance/expenses/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.expenses.new}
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
          <Link href="/finance/expenses" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.finance.expenses.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {expenses.length === 0 ? (
          <EmptyState icon={ReceiptText} title={t.finance.expenses.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.expenses.number}</Th>
                    <Th>{t.finance.expenses.expenseDate}</Th>
                    <Th>{t.finance.expenses.payee}</Th>
                    <Th>{t.finance.expenses.category}</Th>
                    <Th>{t.finance.common.department}</Th>
                    <Th align="right">{t.finance.expenses.amount}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((expense) => (
                    <Tr key={expense.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/finance/expenses/${expense.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {expenseNumber(expense.seq, expense.expenseDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(expense.expenseDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/finance/expenses/${expense.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {expense.payee}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{expense.createdBy.fullName}</p>
                      </Td>
                      <Td className="text-muted">
                        {t.finance.expenses.categories[expense.category as keyof typeof t.finance.expenses.categories] ??
                          expense.category}
                      </Td>
                      <Td className="text-muted">{expense.department?.name ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">{formatTzs(expense.amount)}</Td>
                      <Td>
                        <StatusBadge
                          status={financeStatusKey(expense.status)}
                          label={t.finance.statuses[expense.status]}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {expenses.map((expense) => (
                <li key={expense.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/finance/expenses/${expense.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {expense.payee}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {expenseNumber(expense.seq, expense.expenseDate)} · {formatDay(expense.expenseDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={financeStatusKey(expense.status)}
                      label={t.finance.statuses[expense.status]}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[12px]">
                    <span className="text-muted">
                      {t.finance.expenses.categories[expense.category as keyof typeof t.finance.expenses.categories] ??
                        expense.category}
                    </span>
                    <span className="font-semibold tabular-nums text-navy">{formatTzs(expense.amount)}</span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="print-hidden">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/finance/expenses"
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

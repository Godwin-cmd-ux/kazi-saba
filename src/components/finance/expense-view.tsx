"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { expenseNumber, financeStatusKey } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["SUBMITTED", "APPROVED", "PAID", "REJECTED"] as const;
const PAGE_SIZE = 12;

export type ExpenseRow = {
  id: string;
  seq: number | null;
  expenseDate: string;
  payee: string;
  category: string;
  departmentName: string | null;
  creatorName: string | null;
  amount: string;
  status: string;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function buildLocalRows(
  expenses: LocalRow[],
  departments: LocalRow[],
  users: LocalRow[],
): ExpenseRow[] {
  const departmentsById = new Map(departments.map((row) => [asString(row.id), row]));
  const usersById = new Map(users.map((row) => [asString(row.id), row]));
  return expenses.map((row) => {
    const departmentId = asString(row.departmentId);
    const department = departmentId ? departmentsById.get(departmentId) : undefined;
    const createdById = asString(row.createdById);
    const creator = createdById ? usersById.get(createdById) : undefined;
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      expenseDate: toDateString(row.expenseDate) ?? "",
      payee: asString(row.payee),
      category: asString(row.category) || "OTHER",
      departmentName: department
        ? asString(department.name) || asString(department.nameSw) || null
        : null,
      creatorName: creator ? asString(creator.fullName) || null : null,
      amount: asString(row.amount) || "0",
      status: asString(row.status) || "SUBMITTED",
    };
  });
}

export function applyExpenseFilters(rows: ExpenseRow[], status: string): ExpenseRow[] {
  return rows
    .filter((row) => !status || row.status === status)
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.id.localeCompare(a.id));
}

export function ExpenseView({
  t,
  locale,
  initialExpenses,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialExpenses: ExpenseRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialExpenses);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's expenses with an empty register, so the
    // server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialExpenses.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [expenses, departments, users] = await Promise.all([
          bridge.listRecords({ resource: "Expense", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 200 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        const localRows = buildLocalRows(expenses, departments, users);
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(localRows);
        setLocal(true);
      } catch {
        // The server-rendered data remains visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialExpenses.length, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyExpenseFilters(rows, statusFilter) : rows),
    [rows, statusFilter, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : page;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.expenses.title}
        filters={
          statusFilter
            ? [t.finance.statuses[statusFilter as keyof typeof t.finance.statuses] ?? statusFilter]
            : []
        }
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
              {canCreate ? (
                <Link href="/finance/expenses/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.expenses.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form
        method="get"
        className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <Select
          name="status"
          defaultValue={statusFilter}
          className="sm:w-56"
          aria-label={t.finance.common.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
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
        {pageRows.length === 0 ? (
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
                  {pageRows.map((expense) => (
                    <Tr key={expense.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/finance/expenses/${expense.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {expense.seq !== null && expense.expenseDate
                            ? expenseNumber(expense.seq, new Date(expense.expenseDate))
                            : "—"}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {expense.expenseDate ? formatDay(expense.expenseDate, localeKey) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/finance/expenses/${expense.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {expense.payee}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{expense.creatorName ?? "—"}</p>
                      </Td>
                      <Td className="text-muted">
                        {t.finance.expenses.categories[
                          expense.category as keyof typeof t.finance.expenses.categories
                        ] ?? expense.category}
                      </Td>
                      <Td className="text-muted">{expense.departmentName ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(expense.amount)}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={financeStatusKey(expense.status)}
                          label={
                            t.finance.statuses[expense.status as keyof typeof t.finance.statuses] ??
                            expense.status
                          }
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((expense) => (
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
                        {expense.seq !== null && expense.expenseDate
                          ? expenseNumber(expense.seq, new Date(expense.expenseDate))
                          : "—"}{" "}
                        · {expense.expenseDate ? formatDay(expense.expenseDate, localeKey) : "—"}
                      </p>
                    </div>
                    <StatusBadge
                      status={financeStatusKey(expense.status)}
                      label={
                        t.finance.statuses[expense.status as keyof typeof t.finance.statuses] ??
                        expense.status
                      }
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[12px]">
                    <span className="text-muted">
                      {t.finance.expenses.categories[
                        expense.category as keyof typeof t.finance.expenses.categories
                      ] ?? expense.category}
                    </span>
                    <span className="font-semibold tabular-nums text-navy">
                      {formatTzs(expense.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="print-hidden">
              {local ? (
                totalPages > 1 ? (
                  <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
                    <button
                      type="button"
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                      disabled={currentPage <= 1}
                      onClick={() => setPage(Math.max(1, currentPage - 1))}
                    >
                      {t.common.previous}
                    </button>
                    <span className="text-[12px] text-muted">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                    >
                      {t.common.next}
                    </button>
                  </div>
                ) : null
              ) : (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  basePath="/finance/expenses"
                  params={{ status: statusFilter }}
                  previousLabel={t.common.previous}
                  nextLabel={t.common.next}
                />
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

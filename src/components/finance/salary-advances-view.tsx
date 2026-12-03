"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Banknote, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { employeeNumber, formatDay, formatTzs } from "@/lib/hr/format";
import { financeStatusKey, salaryAdvanceNumber } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "APPROVED", "PAID", "CLOSED", "REJECTED"] as const;

export type SalaryAdvanceRow = {
  id: string;
  seq: number | null;
  employeeId: string;
  employeeName: string;
  employeeSeq: number | null;
  requestDate: string;
  recoveryMonths: number;
  amount: string;
  balance: string;
  status: string;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Recoveries booked so far, and the outstanding balance the website shows. */
function buildLocalRows(
  advances: LocalRow[],
  recoveries: LocalRow[],
  employees: LocalRow[],
  items: LocalRow[],
  runs: LocalRow[],
): SalaryAdvanceRow[] {
  // Only recoveries booked by a posted payroll run count, exactly as
  // salaryAdvanceBalances does on the server: a draft run does not reduce an
  // advance until it is posted.
  const postedRuns = new Set(
    runs.filter((row) => asString(row.status) === "POSTED").map((row) => asString(row.id)),
  );
  const postedItems = new Set(
    items.filter((row) => postedRuns.has(asString(row.runId))).map((row) => asString(row.id)),
  );
  const recovered = new Map<string, number>();
  for (const row of recoveries) {
    if (!postedItems.has(asString(row.payrollItemId))) continue;
    const advanceId = asString(row.advanceId);
    if (!advanceId) continue;
    recovered.set(advanceId, (recovered.get(advanceId) ?? 0) + asNumber(row.amount));
  }
  const employeeById = new Map(employees.map((row) => [asString(row.id), row]));

  return advances
    .map((row) => {
      const id = asString(row.id);
      const status = asString(row.status) || "PENDING";
      const amount = asNumber(row.amount);
      const employee = employeeById.get(asString(row.employeeId));
      const balance =
        status === "PAID" || status === "CLOSED"
          ? round2(Math.max(0, amount - (recovered.get(id) ?? 0)))
          : 0;
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        employeeId: asString(row.employeeId),
        employeeName: employee ? asString(employee.fullName) : "—",
        employeeSeq: employee && typeof employee.seq === "number" ? employee.seq : null,
        requestDate: asString(row.requestDate).slice(0, 10),
        recoveryMonths: asNumber(row.recoveryMonths) || 1,
        amount: String(amount),
        balance: String(balance),
        status,
      } satisfies SalaryAdvanceRow;
    })
    .sort((a, b) => (a.requestDate === b.requestDate ? (b.seq ?? 0) - (a.seq ?? 0) : a.requestDate < b.requestDate ? 1 : -1));
}

export function filterSalaryAdvances(rows: SalaryAdvanceRow[], status: string): SalaryAdvanceRow[] {
  return status ? rows.filter((row) => row.status === status) : rows;
}

function numberFor(row: SalaryAdvanceRow): string {
  if (row.seq === null || !row.requestDate) return "—";
  return salaryAdvanceNumber(row.seq, new Date(`${row.requestDate}T00:00:00.000Z`));
}

export function SalaryAdvancesView({
  t,
  localeKey,
  initialRows,
  initialStatus,
  initialTotal,
  initialPage,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  localeKey: string;
  initialRows: SalaryAdvanceRow[];
  initialStatus: string;
  initialTotal: number;
  initialPage: number;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [rows, setRows] = useState(initialRows);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's advances with an empty register, so the
    // server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [advances, recoveries, employees, items, runs] = await Promise.all([
          bridge.listRecords({ resource: "SalaryAdvance", limit: 5000 }),
          bridge.listRecords({ resource: "SalaryAdvanceRecovery", limit: 20000 }),
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
          bridge.listRecords({ resource: "PayrollItem", limit: 20000 }),
          bridge.listRecords({ resource: "PayrollRun", limit: 500 }),
        ]);
        if (cancelled) return;
        const localRows = buildLocalRows(advances, recoveries, employees, items, runs);
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(localRows);
        setLocal(true);
      } catch {
        // The server-rendered page stays visible if the local profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows.length, initialTotal]);

  const filtered = useMemo(
    () => (local ? filterSalaryAdvances(rows, statusFilter) : rows),
    [rows, statusFilter, local],
  );
  const totalPages = Math.max(1, Math.ceil((local ? filtered.length : initialTotal) / PAGE_SIZE));
  // A printed register is the whole filtered list, not one screen of it.
  const visible = local
    ? printMode
      ? filtered
      : filtered.slice((Math.min(page, totalPages) - 1) * PAGE_SIZE, Math.min(page, totalPages) * PAGE_SIZE)
    : filtered;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={t.finance.salaryAdvances.title}
        filters={statusFilter ? [t.finance.statuses[statusFilter as keyof typeof t.finance.statuses] ?? statusFilter] : []}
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
              {canCreate ? (
                <Link href="/finance/salary-advances/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.salaryAdvances.new}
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
          <Link href="/finance/salary-advances" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{local ? filtered.length : initialTotal}</span>{" "}
          {t.finance.salaryAdvances.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {visible.length === 0 ? (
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
                  {visible.map((row) => {
                    const balance = Number(row.balance) || 0;
                    const href = `/finance/salary-advances/${row.id}`;
                    return (
                      <Tr key={row.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link href={href} className="hover:text-orange-700 hover:underline">
                            {numberFor(row)}
                          </Link>
                        </Td>
                        <Td>
                          <Link href={href} className="font-semibold text-navy hover:text-orange-700 hover:underline">
                            {row.employeeName}
                          </Link>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">
                            {row.employeeSeq !== null ? employeeNumber(row.employeeSeq) : "—"}
                          </p>
                        </Td>
                        <Td className="whitespace-nowrap text-muted">
                          {row.requestDate ? formatDay(new Date(`${row.requestDate}T00:00:00.000Z`), localeKey) : "—"}
                        </Td>
                        <Td align="right" className="text-muted">{row.recoveryMonths}</Td>
                        <Td align="right" className="font-semibold text-navy">{formatTzs(Number(row.amount))}</Td>
                        <Td align="right" className={balance > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                          {formatTzs(balance)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={financeStatusKey(row.status)}
                            label={t.finance.statuses[row.status as keyof typeof t.finance.statuses] ?? row.status}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {visible.map((row) => {
                const balance = Number(row.balance) || 0;
                return (
                  <li key={row.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/finance/salary-advances/${row.id}`}
                          className="truncate text-[13.5px] font-semibold text-navy"
                        >
                          {row.employeeName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {numberFor(row)} ·{" "}
                          {row.requestDate ? formatDay(new Date(`${row.requestDate}T00:00:00.000Z`), localeKey) : "—"}
                        </p>
                      </div>
                      <StatusBadge
                        status={financeStatusKey(row.status)}
                        label={t.finance.statuses[row.status as keyof typeof t.finance.statuses] ?? row.status}
                      />
                    </div>
                    <div className="mt-2 space-y-1 text-right">
                      <p className="text-[12.5px] font-semibold tabular-nums text-navy">
                        {formatTzs(Number(row.amount))}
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
              {local ? (
                <nav
                  className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5 sm:px-6"
                  aria-label={t.finance.salaryAdvances.title}
                >
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={Math.min(page, totalPages) <= 1}
                  >
                    {t.common.previous}
                  </button>
                  <span className="text-[12px] text-muted">
                    {Math.min(page, totalPages)} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    disabled={Math.min(page, totalPages) >= totalPages}
                  >
                    {t.common.next}
                  </button>
                </nav>
              ) : (
                <Pagination
                  page={initialPage}
                  totalPages={totalPages}
                  basePath="/finance/salary-advances"
                  params={{ status: statusFilter || undefined }}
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

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Eye, Pencil, Plus, Search } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDay, hrStatusKey, reportNumber } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PerformanceReportListRow = {
  id: string;
  seq: number | null;
  reportDate: string;
  employeeId: string | null;
  employeeName: string | null;
  departmentId: string;
  departmentName: string;
  departmentNameSw: string;
  submittedById: string | null;
  submittedByName: string | null;
  submittedAt: string | null;
  workCompleted: string;
  status: string;
  createdAt: string;
};

export type PerformanceDepartmentOption = {
  id: string;
  name: string;
  nameSw: string;
};

export type PerformanceFilterState = {
  q: string;
  status: "" | "DRAFT" | "SUBMITTED" | "REVIEWED" | "APPROVED" | "RETURNED";
  department: string;
  page: number;
};

const PAGE_SIZE = 12;
const STATUSES = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"] as const;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function applyPerformanceFilters(
  rows: PerformanceReportListRow[],
  filters: PerformanceFilterState,
): PerformanceReportListRow[] {
  const query = filters.q.trim().toLowerCase();
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .filter((row) => !filters.department || row.departmentId === filters.department)
    .filter((row) => {
      if (!query) return true;
      return (
        row.workCompleted.toLowerCase().includes(query) ||
        (row.departmentName ?? "").toLowerCase().includes(query) ||
        (row.employeeName ?? "").toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (a.reportDate !== b.reportDate) return b.reportDate.localeCompare(a.reportDate);
      return b.createdAt.localeCompare(a.createdAt);
    });
}

export function PerformanceReportsView({
  t,
  locale,
  initialReports,
  initialTotal,
  initialFilters,
  initialDepartments,
  initialPage,
  print,
  canSubmit,
  canWorkflows,
  currentUserId,
  currentUserName,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialReports: PerformanceReportListRow[];
  initialTotal: number;
  initialFilters: PerformanceFilterState;
  initialDepartments: PerformanceDepartmentOption[];
  initialPage: number;
  print: boolean;
  canSubmit: boolean;
  canWorkflows: boolean;
  currentUserId: string;
  currentUserName: string;
}) {
  const x = t.management.performance;
  const [rows, setRows] = useState(initialReports);
  const [departments, setDepartments] = useState(initialDepartments);
  const [local, setLocal] = useState(false);
  const [filters, setFilters] = useState<PerformanceFilterState>(initialFilters);
  const [draft, setDraft] = useState<PerformanceFilterState>(initialFilters);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    // The mirror fills after the page renders. Replacing the server rows with an
    // empty mirror showed "no results" for a register that has rows.
    async function readLocal() {
      try {
        const [reports, employees, departmentRows, users] = await Promise.all([
          bridge!.listRecords({ resource: "DailyPerformanceReport", limit: 5000 }),
          bridge!.listRecords({ resource: "Employee", limit: 5000 }),
          bridge!.listRecords({ resource: "Department", limit: 500 }),
          bridge!.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        if (reports.length === 0 && initialTotal > 0 && attempt < 100) {
          attempt += 1;
          timer = setTimeout(() => void readLocal(), 3000);
          return;
        }
        const employeesById = new Map(employees.map((row) => [asString(row.id), row]));
        const departmentsById = new Map(departmentRows.map((row) => [asString(row.id), row]));
        const usersById = new Map(users.map((row) => [asString(row.id), row]));
        const userName = (id: unknown) => nullableString(usersById.get(asString(id))?.fullName);
        setRows(
          reports.map((row) => {
            const employee = employeesById.get(asString(row.employeeId));
            const department = departmentsById.get(asString(row.departmentId));
            const submittedById = nullableString(row.submittedById);
            return {
              id: asString(row.id),
              seq: typeof row.seq === "number" ? row.seq : null,
              reportDate: dateString(row.reportDate) ?? "",
              employeeId: nullableString(row.employeeId),
              employeeName: nullableString(employee?.fullName),
              departmentId: asString(row.departmentId),
              departmentName: asString(department?.name) || "—",
              departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
              submittedById,
              submittedByName:
                userName(submittedById) ??
                (submittedById === currentUserId ? currentUserName : null),
              submittedAt: dateString(row.submittedAt),
              workCompleted: asString(row.workCompleted),
              status: asString(row.status) || "DRAFT",
              createdAt: dateString(row.createdAt) ?? "",
            };
          }),
        );
        setDepartments(
          departmentRows
            .map((row) => ({
              id: asString(row.id),
              name: asString(row.name),
              nameSw: asString(row.nameSw) || asString(row.name),
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        setLocal(true);
      } catch {
        // Keep the server-rendered rows when no local profile is open.
      }
    }

    void readLocal();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [currentUserId, currentUserName, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyPerformanceFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local
    ? print
      ? filtered
      : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : rows;
  const filterLabels = [
    filters.q ? `${t.common.search}: ${filters.q}` : "",
    filters.department
      ? `${x.department}: ${
          (local ? departments : initialDepartments).find((item) => item.id === filters.department)?.[
            locale === "sw" ? "nameSw" : "name"
          ] ?? filters.department
        }`
      : "",
    filters.status ? `${t.management.fields.status}: ${x.statuses[filters.status]}` : "",
  ].filter((label): label is string => Boolean(label));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={x.title}
        printTitle={x.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={x.body}
        actions={
          <>
            {canWorkflows ? (
              <Link href="/workflows/performance" className={buttonClasses({ variant: "secondary" })}>
                <Eye className="h-4 w-4" aria-hidden />
                {x.myReports}
              </Link>
            ) : null}
            <Link href="/management/performance/summary" className={buttonClasses({ variant: "secondary" })}>
              {x.summaryTitle}
            </Link>
            {canSubmit ? (
              <Link href="/management/performance/new" className={buttonClasses()}>
                <Plus className="h-4 w-4" aria-hidden />
                {x.new}
              </Link>
            ) : null}
          </>
        }
      />

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setFilters({ ...draft, page: 1 });
        }}
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
            aria-hidden
          />
          <Input
            name="q"
            defaultValue={draft.q}
            onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
            placeholder={t.common.search}
            className="pl-9"
            aria-label={t.common.search}
          />
        </div>
        <Select
          name="department"
          value={draft.department}
          onChange={(event) => setDraft((current) => ({ ...current, department: event.target.value }))}
          className="lg:w-56"
          aria-label={x.department}
        >
          <option value="">{t.management.fields.allDepartments}</option>
          {(local ? departments : initialDepartments).map((department) => (
            <option key={department.id} value={department.id}>
              {locale === "sw" ? department.nameSw : department.name}
            </option>
          ))}
        </Select>
        <Select
          name="status"
          value={draft.status}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              status: event.target.value as PerformanceFilterState["status"],
            }))
          }
          className="lg:w-44"
          aria-label={t.management.fields.status}
        >
          <option value="">{t.management.fields.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {x.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/performance" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {x.reportsCount}
          </p>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title={x.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{x.reportDate}</Th>
                    <Th>{t.management.leave.employee}</Th>
                    <Th>{x.department}</Th>
                    <Th>{x.submittedBy}</Th>
                    <Th>{x.submittedAt}</Th>
                    <Th className="hidden print:table-cell">{x.workCompleted}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((report) => (
                    <Tr key={report.id}>
                      <Td>
                        <Link
                          href={`/management/performance/${report.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {formatDay(report.reportDate, localeKey)}
                        </Link>
                        <span className="block font-mono text-[10.5px] text-muted">
                          {report.seq === null ? "—" : reportNumber(report.seq, report.reportDate)}
                        </span>
                      </Td>
                      <Td className="text-muted">{report.employeeName ?? "—"}</Td>
                      <Td>{locale === "sw" ? report.departmentNameSw : report.departmentName}</Td>
                      <Td className="text-muted">{report.submittedByName ?? "—"}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {report.submittedAt ? formatDay(report.submittedAt, localeKey) : "—"}
                      </Td>
                      <Td className="hidden max-w-[260px] print:table-cell">{report.workCompleted}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(report.status)}
                          label={x.statuses[report.status as keyof typeof x.statuses] ?? report.status}
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <div className="flex items-center justify-end gap-1">
                          {(report.status === "DRAFT" || report.status === "RETURNED") &&
                          report.submittedById === currentUserId &&
                          canSubmit ? (
                            <Link
                              href={`/management/performance/${report.id}/edit`}
                              className={buttonClasses({ variant: "ghost", size: "sm" })}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              {report.status === "RETURNED" ? x.edit : x.editDraft}
                            </Link>
                          ) : null}
                          <Link
                            href={`/management/performance/${report.id}`}
                            className={buttonClasses({ variant: "ghost", size: "sm" })}
                          >
                            <Eye className="h-4 w-4" aria-hidden />
                            {t.common.open}
                          </Link>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((report) => (
                <li key={report.id}>
                  <Link href={`/management/performance/${report.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-navy">
                          {formatDay(report.reportDate, localeKey)}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {locale === "sw" ? report.departmentNameSw : report.departmentName}
                        </p>
                        {report.employeeName ? (
                          <p className="text-[11px] text-muted">{report.employeeName}</p>
                        ) : null}
                      </div>
                      <StatusBadge
                        status={hrStatusKey(report.status)}
                        label={x.statuses[report.status as keyof typeof x.statuses] ?? report.status}
                      />
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11.5px] leading-5 text-muted">{report.workCompleted}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {!print ? (
          local ? (
            totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
                <button
                  type="button"
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                  disabled={page <= 1}
                  onClick={() => setFilters((current) => ({ ...current, page: Math.max(1, page - 1) }))}
                >
                  {t.common.previous}
                </button>
                <span className="text-[12px] text-muted">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                  disabled={page >= totalPages}
                  onClick={() =>
                    setFilters((current) => ({ ...current, page: Math.min(totalPages, page + 1) }))
                  }
                >
                  {t.common.next}
                </button>
              </div>
            ) : null
          ) : (
            <Pagination
              page={page}
              totalPages={totalPages}
              basePath="/management/performance"
              params={{
                q: initialFilters.q,
                status: initialFilters.status,
                department: initialFilters.department,
                page: String(page),
              }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          )
        ) : null}
      </section>
    </div>
  );
}

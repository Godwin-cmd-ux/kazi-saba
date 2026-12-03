"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, Plus, Search, Users } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { employeeNumber, formatDay, hrStatusKey } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type EmployeeListRow = {
  id: string;
  seq: number | null;
  fullName: string;
  phone: string;
  email: string | null;
  category: string;
  departmentId: string;
  positionId: string | null;
  departmentName: string;
  departmentNameSw: string;
  positionTitle: string | null;
  positionTitleSw: string | null;
  hiredAt: string | null;
  status: string;
};

export type EmployeeFilterState = {
  q: string;
  department: string;
  position: string;
  status: "ACTIVE" | "ARCHIVED" | "ALL";
  page: number;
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
  employees: LocalRow[],
  departments: LocalRow[],
  positions: LocalRow[],
): EmployeeListRow[] {
  const departmentMap = new Map(departments.map((row) => [asString(row.id), row]));
  const positionMap = new Map(positions.map((row) => [asString(row.id), row]));
  return employees.map((row) => {
    const department = departmentMap.get(asString(row.departmentId));
    const position = positionMap.get(asString(row.positionId));
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      fullName: asString(row.fullName),
      phone: asString(row.phone),
      email: typeof row.email === "string" ? row.email : null,
      category: asString(row.category) || "PERMANENT",
      departmentId: asString(row.departmentId),
      positionId: typeof row.positionId === "string" ? row.positionId : null,
      departmentName: asString(department?.name) || "—",
      departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
      positionTitle: typeof position?.title === "string" ? position.title : null,
      positionTitleSw: typeof position?.titleSw === "string" ? position.titleSw : null,
      hiredAt: toDateString(row.hiredAt),
      status: asString(row.status) || "ACTIVE",
    };
  });
}

export function applyEmployeeFilters(
  rows: EmployeeListRow[],
  filters: EmployeeFilterState,
): EmployeeListRow[] {
  const query = filters.q.trim().toLowerCase();
  const seqMatch = /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(query)?.[1] ?? (/^0*\d+$/.test(query) ? query : null);
  return rows
    .filter((row) => filters.status === "ALL" || row.status === filters.status)
    .filter((row) => !filters.department || row.departmentId === filters.department)
    .filter((row) => !filters.position || row.positionId === filters.position)
    .filter((row) => {
      if (!query) return true;
      if (seqMatch !== null && String(row.seq ?? "") === String(Number(seqMatch))) return true;
      return (
        row.fullName.toLowerCase().includes(query) ||
        row.phone.includes(filters.q.trim()) ||
        (row.email ?? "").toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status.localeCompare(b.status);
      return a.fullName.localeCompare(b.fullName);
    });
}

const PAGE_SIZE = 12;

export function EmployeesView({
  t,
  locale,
  initialEmployees,
  initialTotal,
  initialPage,
  initialFilters,
  departments,
  positions,
  canCreate,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialEmployees: EmployeeListRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: EmployeeFilterState;
  departments: { id: string; label: string }[];
  positions: { id: string; label: string }[];
  canCreate: boolean;
}) {
  const [filters, setFilters] = useState<EmployeeFilterState>(initialFilters);
  const [draft, setDraft] = useState(initialFilters);
  const [rows, setRows] = useState(initialEmployees);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const readLocal = async (): Promise<void> => {
      try {
        const [employees, departmentRows, positionRows] = await Promise.all([
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
          bridge.listRecords({ resource: "Position", limit: 500 }),
        ]);
        if (cancelled) return;
        // An empty mirror is what a desktop has before its first snapshot
        // arrives. Treating it as the register would report "no results" for
        // a company that has employees, so keep the server rows and retry.
        if (employees.length === 0 && initialTotal > 0 && attempt < 100) {
          attempt += 1;
          retry = setTimeout(() => void readLocal(), 3000);
          return;
        }
        setRows(buildLocalRows(employees, departmentRows, positionRows));
        setLocal(true);
      } catch {
        // The server-rendered data remains visible if the local profile is closed.
      }
    };

    void readLocal();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [initialTotal]);

  useEffect(() => {
    if (!local) return;
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [employees, departmentRows, positionRows] = await Promise.all([
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
          bridge.listRecords({ resource: "Position", limit: 500 }),
        ]);
        if (!cancelled) setRows(buildLocalRows(employees, departmentRows, positionRows));
      } catch {
        // Keep the previous rows; sync status will surface the problem.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [local]);

  const filtered = useMemo(
    () => (local ? applyEmployeeFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;

  const status = filters.status;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.employees.title}
        printTitle={t.management.employees.title}
        printLabel={t.common.print}
        printFilters={[]}
        description={t.management.employees.body}
        actions={
          canCreate ? (
            <Link href="/management/employees/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.employees.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setFilters({ ...draft, page: 1 });
        }}
      >
        <div className="grid gap-3 lg:grid-cols-[1fr_200px_200px_160px_auto]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
              aria-hidden
            />
            <Input
              name="q"
              defaultValue={draft.q}
              onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
              placeholder={t.management.fields.search}
              className="pl-9"
              aria-label={t.management.fields.search}
            />
          </div>
          <Select
            name="department"
            defaultValue={draft.department}
            onChange={(event) => setDraft((current) => ({ ...current, department: event.target.value }))}
            aria-label={t.management.fields.department}
          >
            <option value="">{t.management.fields.allDepartments}</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.label}
              </option>
            ))}
          </Select>
          <Select
            name="position"
            defaultValue={draft.position}
            onChange={(event) => setDraft((current) => ({ ...current, position: event.target.value }))}
            aria-label={t.management.fields.position}
          >
            <option value="">{t.management.fields.allPositions}</option>
            {positions.map((position) => (
              <option key={position.id} value={position.id}>
                {position.label}
              </option>
            ))}
          </Select>
          <Select
            name="status"
            defaultValue={draft.status}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                status: event.target.value as EmployeeFilterState["status"],
              }))
            }
            aria-label={t.management.fields.status}
          >
            <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
            <option value="ARCHIVED">{t.management.statuses.ARCHIVED}</option>
            <option value="ALL">{t.common.all}</option>
          </Select>
          <div className="flex items-center gap-2">
            <button type="submit" className={buttonClasses({ variant: "navy" })}>
              {t.common.apply}
            </button>
            <Link href="/management/employees" className={buttonClasses({ variant: "secondary" })}>
              {t.common.clear}
            </Link>
          </div>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.employees.results}
          </p>
          <Badge tone={status === "ARCHIVED" ? "neutral" : "success"} dot>
            {status === "ALL"
              ? t.common.all
              : status === "ARCHIVED"
                ? t.management.statuses.ARCHIVED
                : t.management.statuses.ACTIVE}
          </Badge>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t.management.employees.noResults}
            action={
              <Link href="/management/employees" className={buttonClasses({ variant: "secondary", size: "sm" })}>
                {t.management.employees.clear}
              </Link>
            }
          />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.employees.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th>{t.management.fields.position}</Th>
                    <Th>{t.management.fields.category}</Th>
                    <Th>{t.management.fields.hiredAt}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((employee) => (
                    <Tr key={employee.id}>
                      <Td className="font-mono text-[11.5px] text-muted">
                        {employee.seq !== null ? employeeNumber(employee.seq) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {employee.fullName}
                        </Link>
                        <span className="block text-[11px] text-muted">{employee.phone}</span>
                      </Td>
                      <Td>{locale === "sw" ? employee.departmentNameSw : employee.departmentName}</Td>
                      <Td className="text-muted">
                        {employee.positionTitle
                          ? locale === "sw" && employee.positionTitleSw
                            ? employee.positionTitleSw
                            : employee.positionTitle
                          : "—"}
                      </Td>
                      <Td>
                        <Badge tone="neutral">
                          {t.management.categories[employee.category as keyof typeof t.management.categories] ??
                            employee.category}
                        </Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {employee.hiredAt ? formatDay(employee.hiredAt, locale === "sw" ? "sw-TZ" : "en-GB") : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(employee.status)}
                          label={
                            t.management.statuses[employee.status as keyof typeof t.management.statuses] ??
                            employee.status
                          }
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                          aria-label={`${t.management.employees.viewProfile}: ${employee.fullName}`}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.management.employees.viewProfile}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((employee) => (
                <li key={employee.id}>
                  <Link href={`/management/employees/${employee.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{employee.fullName}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {employee.seq !== null ? employeeNumber(employee.seq) : "—"} · {employee.phone}
                        </p>
                      </div>
                      <StatusBadge
                        status={hrStatusKey(employee.status)}
                        label={
                          t.management.statuses[employee.status as keyof typeof t.management.statuses] ??
                          employee.status
                        }
                      />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {locale === "sw" ? employee.departmentNameSw : employee.departmentName} ·{" "}
                      {t.management.categories[employee.category as keyof typeof t.management.categories] ??
                        employee.category}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {local ? (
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
                onClick={() => setFilters((current) => ({ ...current, page: Math.min(totalPages, page + 1) }))}
              >
                {t.common.next}
              </button>
            </div>
          ) : null
        ) : (
          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/management/employees"
            params={{
              q: filters.q,
              department: filters.department,
              position: filters.position,
              status,
              page: String(page),
            }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

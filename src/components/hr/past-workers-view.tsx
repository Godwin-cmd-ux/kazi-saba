"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Archive, Eye, Search } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { employeeNumber, formatDay } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PastWorkerRow = {
  id: string;
  seq: number;
  fullName: string;
  phone: string;
  departmentName: string;
  departmentNameSw: string;
  archivedAt: string | null;
  archiveReason: string | null;
};

const PAGE_SIZE = 12;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function sequenceMatch(query: string): number | null {
  const fromNumber = /^ks[- ]?emp[- ]?0*(\d+)$/i.exec(query)?.[1];
  if (fromNumber) return Number(fromNumber);
  return /^0*\d+$/.test(query) ? Number(query.replace(/^0+/, "") || "0") : null;
}

export function applyPastWorkerFilters(rows: PastWorkerRow[], query: string): PastWorkerRow[] {
  const q = query.trim();
  const seq = q ? sequenceMatch(q) : null;
  const needle = q.toLowerCase();
  return rows
    .filter((row) => {
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(needle) ||
        row.phone.includes(q) ||
        row.seq === seq
      );
    })
    .sort((a, b) => {
      const archived = (b.archivedAt ?? "").localeCompare(a.archivedAt ?? "");
      return archived !== 0 ? archived : a.fullName.localeCompare(b.fullName);
    });
}

export function PastWorkersView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialQuery,
  initialPage,
  print,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: PastWorkerRow[];
  initialTotal: number;
  initialQuery: string;
  initialPage: number;
  print: boolean;
  savedMessage: string | null;
}) {
  const x = t.management.past;
  const [rows, setRows] = useState(initialRows);
  const [local, setLocal] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(initialPage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [employees, departments] = await Promise.all([
        bridge.listRecords({ resource: "Employee", limit: 5000, where: { status: "ARCHIVED" } }),
        bridge.listRecords({ resource: "Department", limit: 500 }),
      ]);
      const departmentsById = new Map(departments.map((row) => [asString(row.id), row]));
      setRows(
        employees.map((row) => {
          const department = departmentsById.get(asString(row.departmentId));
          return {
            id: asString(row.id),
            seq: typeof row.seq === "number" ? row.seq : 0,
            fullName: asString(row.fullName),
            phone: asString(row.phone),
            departmentName: asString(department?.name) || "—",
            departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
            archivedAt: dateString(row.archivedAt),
            archiveReason: typeof row.archiveReason === "string" ? row.archiveReason : null,
          };
        }),
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered rows when no local profile is open.
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(
    () => (local ? applyPastWorkerFilters(rows, query) : rows),
    [rows, query, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? print
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={x.title}
        printTitle={x.title}
        printLabel={t.common.print}
        printFilters={query ? [`${t.management.fields.search}: ${query}`] : []}
        description={x.body}
      />

      {savedMessage ? (
        <div className="print-hidden">
          <FlashToast>{savedMessage}</FlashToast>
        </div>
      ) : null}

      <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3">
        <p className="text-[12px] leading-5 text-muted">{x.notMixNote}</p>
      </div>

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setPage(1);
        }}
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60"
            aria-hidden
          />
          <Input
            name="q"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={t.management.fields.search}
            className="pl-9"
            aria-label={t.management.fields.search}
          />
        </div>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/past-workers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {x.title}
          </p>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={Archive} title={x.empty} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.employees.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th>{x.archivedOn}</Th>
                    <Th>{x.reason}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((employee) => (
                    <Tr key={employee.id}>
                      <Td className="font-mono text-[11.5px] text-muted">
                        {employeeNumber(employee.seq)}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {employee.fullName}
                        </Link>
                      </Td>
                      <Td>{locale === "sw" ? employee.departmentNameSw : employee.departmentName}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {employee.archivedAt ? formatDay(employee.archivedAt, localeKey) : "—"}
                      </Td>
                      <Td className="max-w-[260px] truncate text-muted print:overflow-visible print:whitespace-normal print:break-words print:text-clip">
                        {employee.archiveReason ?? "—"}
                      </Td>
                      <Td>
                        <StatusBadge status="archived" label={t.management.statuses.ARCHIVED} />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/employees/${employee.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {x.view}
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
                          {employeeNumber(employee.seq)} ·{" "}
                          {locale === "sw" ? employee.departmentNameSw : employee.departmentName}
                        </p>
                      </div>
                      <StatusBadge status="archived" label={t.management.statuses.ARCHIVED} />
                    </div>
                    {employee.archivedAt ? (
                      <p className="mt-2 text-[11px] text-muted">
                        {x.archivedOn}: {formatDay(employee.archivedAt, localeKey)}
                      </p>
                    ) : null}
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
              page={currentPage}
              totalPages={totalPages}
              basePath="/management/past-workers"
              params={{ q: initialQuery, page: String(currentPage) }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          )
        ) : null}
      </section>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import { formatDayTime, formatTzs } from "@/lib/hr/format";
import { clearanceSourceHref, clearanceStatusKey } from "@/lib/finance/clearance";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["PENDING", "CLEARED", "REJECTED"] as const;
const PAGE_SIZE = 20;

export type ClearanceRow = {
  id: string;
  seq: number | null;
  sourceType: string;
  sourceId: string;
  departmentCode: string;
  description: string;
  amount: string;
  requestedByName: string | null;
  requestedAt: string;
  status: string;
};

export type ClearanceFilterState = {
  status: string;
  department: string;
  q: string;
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

function buildLocalRows(clearances: LocalRow[], users: LocalRow[]): ClearanceRow[] {
  const usersById = new Map(users.map((row) => [asString(row.id), row]));
  return clearances.map((row) => {
    const requestedById = asString(row.requestedById);
    const requester = requestedById ? usersById.get(requestedById) : undefined;
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      sourceType: asString(row.sourceType),
      sourceId: asString(row.sourceId),
      departmentCode: asString(row.departmentCode) || "FIN",
      description: asString(row.description),
      amount: asString(row.amount) || "0",
      requestedByName: requester ? asString(requester.fullName) || null : null,
      requestedAt: toDateString(row.requestedAt) ?? "",
      status: asString(row.status) || "PENDING",
    };
  });
}

function statusKey(status: string) {
  return clearanceStatusKey(
    status === "CLEARED" ? "CLEARED" : status === "REJECTED" ? "REJECTED" : "PENDING",
  );
}

export function applyClearanceFilters(
  rows: ClearanceRow[],
  filters: ClearanceFilterState,
): ClearanceRow[] {
  const term = filters.q.trim().toLowerCase();
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .filter((row) => !filters.department || row.departmentCode === filters.department)
    .filter(
      (row) =>
        !term ||
        row.description.toLowerCase().includes(term) ||
        row.sourceType.toLowerCase().includes(term) ||
        (row.requestedByName ?? "").toLowerCase().includes(term),
    )
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

export function ClearanceView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPending,
  initialPage,
  initialFilters,
  departments,
  printedOn,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: ClearanceRow[];
  initialTotal: number;
  initialPending: number;
  initialPage: number;
  initialFilters: ClearanceFilterState;
  departments: { code: string; label: string }[];
  printedOn: string;
  printMode: boolean;
}) {
  const [filters, setFilters] = useState<ClearanceFilterState>(initialFilters);
  const [draftQuery, setDraftQuery] = useState(initialFilters.q);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialRows);
  const [local, setLocal] = useState(false);
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's claims with an empty register, so the
    // server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialRows.length > 0 || initialPending > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [clearances, users] = await Promise.all([
          bridge.listRecords({ resource: "FinanceClearance", limit: 5000 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        const localRows = buildLocalRows(clearances, users);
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
  }, [initialRows.length, initialPending]);

  const filtered = useMemo(() => (local ? applyClearanceFilters(rows, filters) : rows), [
    rows,
    filters,
    local,
  ]);
  const total = local ? filtered.length : initialTotal;
  const pendingCount = local ? rows.filter((row) => row.status === "PENDING").length : initialPending;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : page;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  const filterLabels = [
    filters.status
      ? (x.statuses[filters.status as keyof typeof x.statuses] ?? filters.status)
      : x.allStatuses,
    filters.department
      ? (departments.find((item) => item.code === filters.department)?.label ?? filters.department)
      : x.allDepartments,
    ...(filters.q ? [filters.q] : []),
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPrintHeader title={x.title} period={printedOn} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={x.title}
          description={x.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      <section className="card print:hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{x.pendingCount}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-navy">{pendingCount}</p>
          </div>
          <ClipboardCheck className="h-8 w-8 text-navy-200" aria-hidden />
        </div>
        <form
          method="get"
          className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(event) => {
            if (!local) return;
            event.preventDefault();
            setFilters((current) => ({ ...current, q: draftQuery.trim() }));
            setPage(1);
          }}
        >
          <Select
            name="status"
            defaultValue={filters.status}
            aria-label={x.status}
            onChange={(event) => {
              if (!local) return;
              setFilters((current) => ({ ...current, status: event.currentTarget.value }));
              setPage(1);
            }}
          >
            <option value="">{x.allStatuses}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {x.statuses[value]}
              </option>
            ))}
          </Select>
          <Select
            name="department"
            defaultValue={filters.department}
            aria-label={x.department}
            onChange={(event) => {
              if (!local) return;
              setFilters((current) => ({ ...current, department: event.currentTarget.value }));
              setPage(1);
            }}
          >
            <option value="">{x.allDepartments}</option>
            {departments.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </Select>
          <Input
            name="q"
            value={draftQuery}
            onChange={(event) => {
              if (!local) return;
              setDraftQuery(event.currentTarget.value);
            }}
            placeholder={x.search}
            aria-label={x.search}
          />
          <button type="submit" className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">
            {t.common.apply}
          </button>
        </form>
      </section>

      {pageRows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title={x.noResults} />
      ) : (
        <section className="card overflow-hidden">
          <div className="hidden overflow-x-auto print:block">
            <Table minWidth="min-w-[1100px]">
              <thead>
                <tr>
                  <Th>{x.number}</Th>
                  <Th>{x.source}</Th>
                  <Th>{x.department}</Th>
                  <Th>{x.description}</Th>
                  <Th align="right">{x.amount}</Th>
                  <Th>{x.requestedBy}</Th>
                  <Th>{x.requestedAt}</Th>
                  <Th>{x.status}</Th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const href = clearanceSourceHref(row.sourceType, row.sourceId);
                  const sourceLabel = x.sources[row.sourceType as keyof typeof x.sources] ?? row.sourceType;
                  return (
                    <Tr key={row.id}>
                      <Td>
                        <Link
                          className="font-mono text-[12px] font-semibold text-navy hover:underline"
                          href={`/finance/clearance/${row.id}`}
                        >
                          {row.seq !== null ? `FC-${String(row.seq).padStart(5, "0")}` : "—"}
                        </Link>
                      </Td>
                      <Td>
                        {href ? (
                          <Link className="font-medium text-navy hover:underline" href={href}>
                            {sourceLabel}
                          </Link>
                        ) : (
                          sourceLabel
                        )}
                      </Td>
                      <Td>{row.departmentCode}</Td>
                      <Td className="max-w-[280px]">
                        <span className={printMode ? "whitespace-normal break-words" : "line-clamp-2"}>
                          {row.description}
                        </span>
                      </Td>
                      <Td align="right" className="font-semibold">
                        {formatTzs(row.amount)}
                      </Td>
                      <Td>{row.requestedByName ?? "—"}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {row.requestedAt ? formatDayTime(row.requestedAt, localeKey) : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={statusKey(row.status)}
                          label={x.statuses[row.status as keyof typeof x.statuses] ?? row.status}
                        />
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
          <div className="divide-y divide-line print:hidden">
            {pageRows.map((row) => {
              const sourceLabel = x.sources[row.sourceType as keyof typeof x.sources] ?? row.sourceType;
              return (
                <Link
                  key={row.id}
                  href={`/finance/clearance/${row.id}`}
                  className="block space-y-3 p-5 transition-colors hover:bg-canvas/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] text-muted">
                        {row.seq !== null ? `FC-${String(row.seq).padStart(5, "0")}` : "—"} ·{" "}
                        {row.departmentCode}
                      </p>
                      <p className="mt-1 text-[13px] font-semibold text-ink">{sourceLabel}</p>
                    </div>
                    <StatusBadge
                      status={statusKey(row.status)}
                      label={x.statuses[row.status as keyof typeof x.statuses] ?? row.status}
                    />
                  </div>
                  <p className="text-[12.5px] leading-5 text-muted">{row.description}</p>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-muted">{x.requestedBy}</p>
                      <p className="text-[12px] font-medium">{row.requestedByName ?? "—"}</p>
                    </div>
                    <p className="text-right text-[15px] font-bold text-navy">{formatTzs(row.amount)}</p>
                  </div>
                </Link>
              );
            })}
          </div>
          {printMode ? null : (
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
                  basePath="/finance/clearance"
                  params={{
                    status: filters.status,
                    department: filters.department,
                    q: filters.q,
                  }}
                  previousLabel={t.common.previous}
                  nextLabel={t.common.next}
                />
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

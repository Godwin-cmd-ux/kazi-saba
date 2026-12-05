"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { procurementStatusKey, requisitionNumber } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type RequisitionListRow = {
  id: string;
  seq: number | null;
  requestDate: string;
  purpose: string;
  departmentName: string | null;
  lineCount: number;
  estimatedTotal: number;
  status: string;
  createdAt: string | null;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Rebuilds the requisition register from the local snapshot rows. */
export function buildLocalRequisitionRows(
  requisitions: Record<string, unknown>[],
  lines: Record<string, unknown>[],
  departments: Record<string, unknown>[],
  locale: "en" | "sw",
): RequisitionListRow[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const requisitionId = asString(line.requisitionId);
    if (!requisitionId) continue;
    counts.set(requisitionId, (counts.get(requisitionId) ?? 0) + 1);
  }
  const departmentNames = new Map(
    departments.map((row) => [
      asString(row.id),
      asString(locale === "sw" ? row.nameSw : row.name) || asString(row.name),
    ]),
  );
  return requisitions
    .map((row) => {
      const id = asString(row.id);
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        requestDate: toDateString(row.requestDate) ?? "",
        purpose: asString(row.purpose),
        departmentName: departmentNames.get(asString(row.departmentId)) ?? null,
        lineCount: counts.get(id) ?? 0,
        estimatedTotal: toNumber(row.estimatedTotal),
        status: asString(row.status) || "SUBMITTED",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.requestDate.localeCompare(a.requestDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function filterRequisitionRows(
  rows: RequisitionListRow[],
  status: string,
): RequisitionListRow[] {
  return status ? rows.filter((row) => row.status === status) : rows;
}

export function RequisitionsView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: RequisitionListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const r = t.procurement.requisitions;
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank a register the server already rendered;
    // keep the server rows and look again until the local mirror fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [requisitions, lines, departments] = await Promise.all([
          bridge.listRecords({ resource: "Requisition", limit: 5000 }),
          bridge.listRecords({ resource: "RequisitionLine", limit: 20000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }).catch(() => []),
        ]);
        if (cancelled) return;
        if (requisitions.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRequisitionRows(requisitions, lines, departments, locale));
        setLocal(true);
      } catch {
        // The server-rendered table remains visible if the local profile is closed.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows, initialTotal, locale]);

  const filtered = useMemo(
    () => (local ? filterRequisitionRows(rows, statusFilter) : rows),
    [rows, statusFilter, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  const filterLabels = statusFilter
    ? [`${r.filterStatus}: ${r.statuses[statusFilter as keyof typeof r.statuses] ?? statusFilter}`]
    : [];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={r.title} filters={filterLabels} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={r.title}
          description={r.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/procurement/requisitions/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {r.new}
                </Link>
              ) : null}
            </>
          }
        />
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
        <Select
          name="status"
          defaultValue={statusFilter}
          className="sm:w-56"
          aria-label={r.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{r.allStatuses}</option>
          {(["SUBMITTED", "APPROVED", "REJECTED"] as const).map((status) => (
            <option key={status} value={status}>
              {r.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/requisitions" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ClipboardList} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.requestDate}</Th>
                    <Th>{r.purpose}</Th>
                    <Th>{r.department}</Th>
                    <Th align="right">{r.estimatedTotal}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((requisition) => (
                    <Tr key={requisition.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/requisitions/${requisition.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {requisition.seq !== null
                            ? requisitionNumber(requisition.seq, new Date(requisition.requestDate))
                            : "—"}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(requisition.requestDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/requisitions/${requisition.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {requisition.purpose}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {requisition.lineCount} × {r.lines.toLowerCase()}
                        </p>
                      </Td>
                      <Td className="text-muted">{requisition.departmentName ?? "—"}</Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(requisition.estimatedTotal)}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(requisition.status)}
                          label={r.statuses[requisition.status as keyof typeof r.statuses] ?? requisition.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((requisition) => (
                <li key={requisition.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/requisitions/${requisition.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {requisition.purpose}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {requisition.seq !== null
                          ? requisitionNumber(requisition.seq, new Date(requisition.requestDate))
                          : "—"}{" "}
                        · {formatDay(requisition.requestDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(requisition.status)}
                      label={r.statuses[requisition.status as keyof typeof r.statuses] ?? requisition.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">{formatTzs(requisition.estimatedTotal)}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printMode ? (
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
                page={initialPage}
                totalPages={totalPages}
                basePath="/procurement/requisitions"
                params={{ status: initialStatus, page: String(initialPage) }}
                previousLabel={t.common.previous}
                nextLabel={t.common.next}
              />
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}

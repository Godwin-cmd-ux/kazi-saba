"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, Plus } from "lucide-react";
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
import { financeStatusKey, invoiceNumber } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["SUBMITTED", "POSTED", "REJECTED"] as const;
const PAGE_SIZE = 12;

export type SaleRow = {
  id: string;
  seq: number | null;
  saleDate: string;
  customerName: string;
  creatorName: string | null;
  lineCount: number;
  total: string;
  paidAmount: string;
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

function buildLocalRows(sales: LocalRow[], lines: LocalRow[], users: LocalRow[]): SaleRow[] {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const saleId = asString(line.saleId);
    if (!saleId) continue;
    counts.set(saleId, (counts.get(saleId) ?? 0) + 1);
  }
  const usersById = new Map(users.map((row) => [asString(row.id), row]));
  return sales.map((row) => {
    const createdById = asString(row.createdById);
    const creator = createdById ? usersById.get(createdById) : undefined;
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      saleDate: toDateString(row.saleDate) ?? "",
      customerName: asString(row.customerName),
      creatorName: creator ? asString(creator.fullName) || null : null,
      lineCount: counts.get(asString(row.id)) ?? 0,
      total: asString(row.total) || "0",
      paidAmount: asString(row.paidAmount) || "0",
      status: asString(row.status) || "SUBMITTED",
    };
  });
}

export function applySaleFilters(rows: SaleRow[], status: string): SaleRow[] {
  return rows
    .filter((row) => !status || row.status === status)
    .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
}

function statusKey(status: string) {
  return financeStatusKey(
    status === "POSTED" ? "POSTED" : status === "REJECTED" ? "REJECTED" : "SUBMITTED",
  );
}

function outstandingOf(row: SaleRow): number {
  return Math.max(0, (Number(row.total) || 0) - (Number(row.paidAmount) || 0));
}

export function SalesView({
  t,
  locale,
  initialSales,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialSales: SaleRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialSales);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's invoices with an empty register, so the
    // server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialSales.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [sales, lines, users] = await Promise.all([
          bridge.listRecords({ resource: "FinanceSale", limit: 5000 }),
          bridge.listRecords({ resource: "FinanceSaleLine", limit: 20000 }),
          bridge.listRecords({ resource: "User", limit: 2000 }),
        ]);
        if (cancelled) return;
        const localRows = buildLocalRows(sales, lines, users);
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
  }, [initialSales.length, initialTotal]);

  const filtered = useMemo(() => (local ? applySaleFilters(rows, statusFilter) : rows), [
    rows,
    statusFilter,
    local,
  ]);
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
        title={t.finance.sales.title}
        filters={
          statusFilter
            ? [t.finance.statuses[statusFilter as keyof typeof t.finance.statuses] ?? statusFilter]
            : []
        }
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.sales.title}
          description={t.finance.sales.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/finance/sales/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.sales.new}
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
          <Link href="/finance/sales" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.finance.sales.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={FileText} title={t.finance.sales.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.sales.number}</Th>
                    <Th>{t.finance.sales.saleDate}</Th>
                    <Th>{t.finance.common.customer}</Th>
                    <Th align="right">{t.finance.sales.linesTitle}</Th>
                    <Th align="right">{t.finance.sales.total}</Th>
                    <Th align="right">{t.finance.sales.outstanding}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((sale) => {
                    const outstanding = outstandingOf(sale);
                    return (
                      <Tr key={sale.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link
                            href={`/finance/sales/${sale.id}`}
                            className="hover:text-orange-700 hover:underline"
                          >
                            {sale.seq !== null && sale.saleDate
                              ? invoiceNumber(sale.seq, new Date(sale.saleDate))
                              : "—"}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap text-muted">
                          {sale.saleDate ? formatDay(sale.saleDate, localeKey) : "—"}
                        </Td>
                        <Td>
                          <Link
                            href={`/finance/sales/${sale.id}`}
                            className="font-semibold text-navy hover:text-orange-700 hover:underline"
                          >
                            {sale.customerName}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-muted">{sale.creatorName ?? "—"}</p>
                        </Td>
                        <Td align="right" className="text-muted">
                          {sale.lineCount}
                        </Td>
                        <Td align="right" className="font-semibold text-navy">
                          {formatTzs(sale.total)}
                        </Td>
                        <Td align="right" className={outstanding > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                          {formatTzs(outstanding)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={statusKey(sale.status)}
                            label={t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status}
                          />
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((sale) => {
                const outstanding = outstandingOf(sale);
                return (
                  <li key={sale.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/finance/sales/${sale.id}`}
                          className="truncate text-[13.5px] font-semibold text-navy"
                        >
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">
                          {sale.seq !== null && sale.saleDate
                            ? invoiceNumber(sale.seq, new Date(sale.saleDate))
                            : "—"}{" "}
                          · {sale.saleDate ? formatDay(sale.saleDate, localeKey) : "—"}
                        </p>
                      </div>
                      <StatusBadge
                        status={statusKey(sale.status)}
                        label={t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[12px]">
                      <span className={outstanding > 0.005 ? "font-semibold text-danger" : "text-muted"}>
                        {t.finance.sales.outstanding}: {formatTzs(outstanding)}
                      </span>
                      <span className="font-semibold tabular-nums text-navy">{formatTzs(sale.total)}</span>
                    </div>
                  </li>
                );
              })}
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
                  basePath="/finance/sales"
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

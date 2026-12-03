"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatDay, formatTzs } from "@/lib/hr/format";
import {
  COMPANY_TAX_TYPES,
  calculationOutstanding,
  companyTaxReference,
  taxStatusKey,
} from "@/lib/finance/tax";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 15;
const STATUSES = ["DRAFT", "ESTIMATED", "ASSESSED", "PAID"] as const;

export type TaxRow = {
  id: string;
  seq: number | null;
  createdAt: string;
  taxType: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  estimatedAmount: string;
  assessedAmount: string | null;
  paidAmount: string;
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

export function buildTaxRows(rows: LocalRow[]): TaxRow[] {
  return rows
    .map((row) => {
      const assessed = row.assessedAmount === null || row.assessedAmount === undefined
        ? null
        : String(asNumber(row.assessedAmount));
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        createdAt: asString(row.createdAt),
        taxType: asString(row.taxType),
        periodStart: asString(row.periodStart).slice(0, 10),
        periodEnd: asString(row.periodEnd).slice(0, 10),
        status: asString(row.status) || "DRAFT",
        estimatedAmount: String(asNumber(row.estimatedAmount)),
        assessedAmount: assessed,
        paidAmount: String(asNumber(row.paidAmount)),
      } satisfies TaxRow;
    })
    .sort((a, b) =>
      a.periodEnd === b.periodEnd ? (b.seq ?? 0) - (a.seq ?? 0) : a.periodEnd < b.periodEnd ? 1 : -1,
    );
}

export function filterTaxRows(
  rows: TaxRow[],
  filters: { type: string; status: string; from: string; to: string },
): TaxRow[] {
  return rows.filter((row) => {
    if (filters.type && row.taxType !== filters.type) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.from && row.periodEnd < filters.from) return false;
    if (filters.to && row.periodStart > filters.to) return false;
    return true;
  });
}

export function taxTotals(rows: TaxRow[]) {
  const sum = rows.reduce(
    (acc, row) => {
      acc.estimated += Number(row.estimatedAmount) || 0;
      acc.assessed += row.assessedAmount === null ? 0 : Number(row.assessedAmount) || 0;
      acc.paid += Number(row.paidAmount) || 0;
      return acc;
    },
    { estimated: 0, assessed: 0, paid: 0 },
  );
  return {
    estimated: round2(sum.estimated),
    assessed: round2(sum.assessed),
    paid: round2(sum.paid),
    outstanding: round2(Math.max(0, sum.assessed - sum.paid)),
  };
}

function balanceOf(row: TaxRow): number {
  return calculationOutstanding(
    row.assessedAmount === null ? null : Number(row.assessedAmount),
    Number(row.paidAmount) || 0,
  );
}

function referenceOf(row: TaxRow): string {
  if (row.seq === null) return "—";
  return companyTaxReference(new Date(row.createdAt || `${row.periodStart}T00:00:00.000Z`), row.seq);
}

export function TaxView({
  t,
  locale,
  localeKey,
  initialRows,
  initialTotal,
  initialPage,
  filters: initialFilters,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: string;
  localeKey: string;
  initialRows: TaxRow[];
  initialTotal: number;
  initialPage: number;
  filters: { type: string; status: string; from: string; to: string };
  canCreate: boolean;
  printMode: boolean;
}) {
  const copy = t.finance.tax;
  const [filters, setFilters] = useState(initialFilters);
  const [rows, setRows] = useState(initialRows);
  const total = initialTotal;
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's calculations with an empty register, so
    // the server rows stay and the mirror is read again until it fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const records = await bridge.listRecords({ resource: "CompanyTaxCalculation", limit: 5000 });
        if (cancelled) return;
        const localRows = buildTaxRows(records);
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(localRows);
        setLocal(true);
      } catch {
        // The server-rendered register stays visible if the profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows.length, initialTotal]);

  const filtered = useMemo(() => (local ? filterTaxRows(rows, filters) : rows), [rows, filters, local]);
  const totals = local ? taxTotals(filtered) : null;
  const shownTotal = local ? filtered.length : total;
  const totalPages = Math.max(1, Math.ceil(shownTotal / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  // A printed register is the whole filtered list, not one screen of it.
  const visible = local
    ? printMode
      ? filtered
      : filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
    : rows;

  const reportPeriod =
    filters.from || filters.to
      ? `${copy.fromPeriod}: ${filters.from || "—"} — ${copy.toPeriod}: ${filters.to || "—"}`
      : locale === "sw"
        ? "Kipindi: Zote"
        : "Period: All periods";
  const printFilters = [
    ...(filters.type ? [`${copy.taxType}: ${copy.types[filters.type as keyof typeof copy.types] ?? filters.type}`] : []),
    ...(filters.status
      ? [`${t.finance.common.status}: ${copy.statuses[filters.status as keyof typeof copy.statuses] ?? filters.status}`]
      : []),
    ...(filters.from ? [`${copy.fromPeriod}: ${filters.from}`] : []),
    ...(filters.to ? [`${copy.toPeriod}: ${filters.to}`] : []),
  ];

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={copy.title} period={reportPeriod} filters={printFilters} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={copy.title}
          description={copy.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/finance/tax/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {copy.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      {totals ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: copy.totalEstimated, value: totals.estimated, tone: "text-navy" },
            { label: copy.totalAssessed, value: totals.assessed, tone: "text-navy" },
            { label: copy.totalPaid, value: totals.paid, tone: "text-success" },
            {
              label: copy.totalOutstanding,
              value: totals.outstanding,
              tone: totals.outstanding > 0.005 ? "text-danger" : "text-navy",
            },
          ].map((item) => (
            <section key={item.label} className="card p-4 sm:p-5">
              <p className="text-[12px] font-medium text-muted">{item.label}</p>
              <p className={`mt-1.5 text-[20px] font-bold leading-none tabular-nums ${item.tone}`}>
                {formatTzs(item.value)}
              </p>
            </section>
          ))}
        </div>
      ) : null}

      <form
        method="get"
        className="card print-hidden grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
        }}
      >
        <Select
          name="type"
          defaultValue={filters.type}
          aria-label={copy.taxType}
          onChange={(event) => {
            if (!local) return;
            setFilters((current) => ({ ...current, type: event.currentTarget.value }));
            setPage(1);
          }}
        >
          <option value="">{copy.allTypes}</option>
          {COMPANY_TAX_TYPES.map((type) => (
            <option key={type} value={type}>{copy.types[type]}</option>
          ))}
        </Select>
        <Select
          name="status"
          defaultValue={filters.status}
          aria-label={t.finance.common.status}
          onChange={(event) => {
            if (!local) return;
            setFilters((current) => ({ ...current, status: event.currentTarget.value }));
            setPage(1);
          }}
        >
          <option value="">{copy.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>{copy.statuses[status]}</option>
          ))}
        </Select>
        <Input
          name="from"
          type="date"
          defaultValue={filters.from}
          aria-label={copy.fromPeriod}
          onChange={(event) => {
            if (!local) return;
            const value = event.currentTarget.value;
            setFilters((current) => ({ ...current, from: value }));
            setPage(1);
          }}
        />
        <Input
          name="to"
          type="date"
          defaultValue={filters.to}
          aria-label={copy.toPeriod}
          onChange={(event) => {
            if (!local) return;
            const value = event.currentTarget.value;
            setFilters((current) => ({ ...current, to: value }));
            setPage(1);
          }}
        />
        <div className="flex gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>{t.common.apply}</button>
          <Link href="/finance/tax" className={buttonClasses({ variant: "secondary" })}>{t.common.clear}</Link>
        </div>
      </form>

      <div className="flex flex-wrap gap-2 print-hidden">
        <Link href="/finance/tax/rules" className={buttonClasses({ variant: "secondary" })}>{copy.rules}</Link>
        <Link href="/finance/tax/settings" className={buttonClasses({ variant: "secondary" })}>{copy.settings}</Link>
      </div>

      <section className="card overflow-hidden">
        {visible.length === 0 ? (
          <EmptyState icon={ReceiptText} title={copy.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1080px]">
                <thead>
                  <tr>
                    <Th>{copy.reference}</Th>
                    <Th>{copy.taxType}</Th>
                    <Th>{copy.periodStart} — {copy.periodEnd}</Th>
                    <Th align="right">{copy.estimatedAmount}</Th>
                    <Th align="right">{copy.assessedAmount}</Th>
                    <Th align="right">{copy.paidAmount}</Th>
                    <Th align="right">{copy.balance}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const balance = balanceOf(row);
                    return (
                      <Tr key={row.id}>
                        <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                          <Link href={`/finance/tax/${row.id}`} className="font-semibold text-navy hover:underline">
                            {referenceOf(row)}
                          </Link>
                        </Td>
                        <Td className="whitespace-nowrap font-medium">
                          {copy.types[row.taxType as keyof typeof copy.types] ?? row.taxType}
                        </Td>
                        <Td className="whitespace-nowrap text-muted">
                          {row.periodStart ? formatDay(new Date(`${row.periodStart}T00:00:00.000Z`), localeKey) : "—"} —{" "}
                          {row.periodEnd ? formatDay(new Date(`${row.periodEnd}T00:00:00.000Z`), localeKey) : "—"}
                        </Td>
                        <Td align="right" className="font-semibold tabular-nums">
                          {formatTzs(Number(row.estimatedAmount))}
                        </Td>
                        <Td align="right" className="tabular-nums">
                          {row.assessedAmount === null ? "—" : formatTzs(Number(row.assessedAmount))}
                        </Td>
                        <Td align="right" className="tabular-nums text-success">{formatTzs(Number(row.paidAmount))}</Td>
                        <Td align="right" className={`font-semibold tabular-nums ${balance > 0.005 ? "text-danger" : "text-muted"}`}>
                          {formatTzs(balance)}
                        </Td>
                        <Td>
                          <StatusBadge
                            status={taxStatusKey(row.status)}
                            label={copy.statuses[row.status as keyof typeof copy.statuses] ?? row.status}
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
                const balance = balanceOf(row);
                return (
                  <li key={row.id} className="space-y-3 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/finance/tax/${row.id}`} className="block truncate font-mono text-[11px] font-semibold text-navy">
                          {referenceOf(row)}
                        </Link>
                        <p className="mt-1 text-[12px] font-semibold text-ink">
                          {copy.types[row.taxType as keyof typeof copy.types] ?? row.taxType}
                        </p>
                      </div>
                      <StatusBadge
                        status={taxStatusKey(row.status)}
                        label={copy.statuses[row.status as keyof typeof copy.statuses] ?? row.status}
                      />
                    </div>
                    <p className="text-[11.5px] text-muted">
                      {row.periodStart ? formatDay(new Date(`${row.periodStart}T00:00:00.000Z`), localeKey) : "—"} —{" "}
                      {row.periodEnd ? formatDay(new Date(`${row.periodEnd}T00:00:00.000Z`), localeKey) : "—"}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-[12px]">
                      <span className="text-muted">{copy.estimatedAmount}</span>
                      <span className="text-right font-semibold text-navy">{formatTzs(Number(row.estimatedAmount))}</span>
                      <span className="text-muted">{copy.balance}</span>
                      <span className={`text-right font-semibold ${balance > 0.005 ? "text-danger" : "text-muted"}`}>
                        {formatTzs(balance)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="print-hidden">
              {local ? (
                <nav className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5 sm:px-6" aria-label={copy.title}>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                    disabled={current <= 1}
                  >
                    {t.common.previous}
                  </button>
                  <span className="text-[12px] text-muted">{current} / {totalPages}</span>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                    disabled={current >= totalPages}
                  >
                    {t.common.next}
                  </button>
                </nav>
              ) : (
                <Pagination
                  page={initialPage}
                  totalPages={totalPages}
                  basePath="/finance/tax"
                  params={{
                    type: filters.type || undefined,
                    status: filters.status || undefined,
                    from: filters.from || undefined,
                    to: filters.to || undefined,
                  }}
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

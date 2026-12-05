"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { formatGrams, formatQuantity, productionNumber } from "@/lib/engineering/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const SHIFTS = ["DAY", "NIGHT"] as const;
const PAGE_SIZE = 15;

export type ProductionRow = {
  id: string;
  seq: number | null;
  reportDate: string;
  shift: string;
  machineCode: string | null;
  tonsMilled: string;
  goldProduced: string;
};

export type ProductionFilterState = {
  shift: string;
  page: number;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function decimalString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "toString" in value) return String(value);
  return "0";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function buildLocalRows(reports: LocalRow[], machines: LocalRow[]): ProductionRow[] {
  const machinesById = new Map(machines.map((row) => [asString(row.id), row]));
  return reports.map((row) => {
    const machineId = asString(row.machineId);
    const machine = machineId ? machinesById.get(machineId) : undefined;
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      reportDate: toDateString(row.reportDate) ?? "",
      shift: asString(row.shift) || "DAY",
      machineCode: machine ? asString(machine.code) || null : null,
      tonsMilled: decimalString(row.tonsMilled),
      goldProduced: decimalString(row.goldProduced),
    };
  });
}

export function applyProductionFilters(
  rows: ProductionRow[],
  filters: ProductionFilterState,
): ProductionRow[] {
  return rows
    .filter((row) => !filters.shift || row.shift === filters.shift)
    .sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.id.localeCompare(a.id));
}

export function ProductionView({
  t,
  locale,
  initialReports,
  initialTotal,
  initialPage,
  initialFilters,
  initialTotals,
  canCreate,
  printMode,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialReports: ProductionRow[];
  initialTotal: number;
  initialPage: number;
  initialTotals: { tonsMilled: string; goldProduced: string };
  initialFilters: ProductionFilterState;
  canCreate: boolean;
  printMode: boolean;
  savedMessage?: string | null;
}) {
  const [filters, setFilters] = useState<ProductionFilterState>(initialFilters);
  const [rows, setRows] = useState(initialReports);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's records with an empty register, so the page keeps
    // the server rows and looks again until the mirror fills.
    const keepServerRows = initialTotal > 0 || initialReports.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [reports, machines] = await Promise.all([
          bridge.listRecords({ resource: "ProductionReport", limit: 5000 }),
          bridge.listRecords({ resource: "Machine", limit: 500 }),
        ]);
        if (cancelled) return;
        if (reports.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(reports, machines));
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
  }, [initialReports, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyProductionFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const shiftParam = filters.shift;

  const localTotals = useMemo(() => {
    let tonsMilled = 0;
    let goldProduced = 0;
    for (const row of filtered) {
      tonsMilled += Number(row.tonsMilled) || 0;
      goldProduced += Number(row.goldProduced) || 0;
    }
    return { tonsMilled, goldProduced };
  }, [filtered]);
  const totals = local
    ? localTotals
    : {
        tonsMilled: Number(initialTotals.tonsMilled) || 0,
        goldProduced: Number(initialTotals.goldProduced) || 0,
      };

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.production.title}
        printTitle={t.engineering.production.title}
        printLabel={t.common.print}
        printFilters={[
          ...(shiftParam
            ? [
                `${t.engineering.production.filterShift}: ${
                  t.engineering.production.shifts[shiftParam as keyof typeof t.engineering.production.shifts]
                }`,
              ]
            : []),
          `${t.engineering.production.totalTons}: ${formatQuantity(totals.tonsMilled, 2, localeKey)}`,
          `${t.engineering.production.totalGold}: ${formatGrams(totals.goldProduced, localeKey)}`,
        ]}
        description={t.engineering.production.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canCreate ? (
            <Link href="/engineering/production/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.production.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setFilters((current) => ({ ...current, page: 1 }));
        }}
      >
        <Select
          name="shift"
          defaultValue={shiftParam}
          className="sm:w-56"
          aria-label={t.engineering.production.filterShift}
          onChange={(event) => {
            if (!local) return;
            setFilters({ shift: event.currentTarget.value, page: 1 });
          }}
        >
          <option value="">{t.engineering.production.allShifts}</option>
          {SHIFTS.map((shift) => (
            <option key={shift} value={shift}>
              {t.engineering.production.shifts[shift]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/production" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] sm:ml-auto">
          <p className="text-muted">
            {t.engineering.production.totalTons}:{" "}
            <span className="font-semibold tabular-nums text-navy">
              {formatQuantity(totals.tonsMilled, 2, localeKey)}
            </span>
          </p>
          <p className="text-muted">
            {t.engineering.production.totalGold}:{" "}
            <span className="font-semibold tabular-nums text-navy">
              {formatGrams(totals.goldProduced, localeKey)}
            </span>
          </p>
        </div>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title={t.engineering.production.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[900px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.production.number}</Th>
                    <Th>{t.engineering.production.reportDate}</Th>
                    <Th>{t.engineering.production.shift}</Th>
                    <Th>{t.engineering.production.machine}</Th>
                    <Th align="right">{t.engineering.production.tonsMilled}</Th>
                    <Th align="right">{t.engineering.production.goldProduced}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((report) => (
                    <Tr key={report.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {report.seq !== null && report.reportDate
                          ? productionNumber(report.seq, new Date(report.reportDate))
                          : "—"}
                      </Td>
                      <Td className="whitespace-nowrap">
                        {report.reportDate ? formatDay(report.reportDate, localeKey) : "—"}
                      </Td>
                      <Td className="text-muted">
                        {t.engineering.production.shifts[
                          report.shift as keyof typeof t.engineering.production.shifts
                        ] ?? report.shift}
                      </Td>
                      <Td className="text-muted">{report.machineCode ?? t.engineering.production.noMachine}</Td>
                      <Td align="right">{formatQuantity(report.tonsMilled, 2, localeKey)}</Td>
                      <Td align="right" className="font-semibold">
                        {formatGrams(report.goldProduced, localeKey)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((report) => (
                <li key={report.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-navy">
                        {report.reportDate ? formatDay(report.reportDate, localeKey) : "—"}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {t.engineering.production.shifts[
                          report.shift as keyof typeof t.engineering.production.shifts
                        ] ?? report.shift}
                        {report.machineCode ? ` · ${report.machineCode}` : ""}
                      </p>
                    </div>
                    <span className="text-[13px] font-semibold tabular-nums text-navy">
                      {formatGrams(report.goldProduced, localeKey)}
                    </span>
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.engineering.production.tonsMilled}: {formatQuantity(report.tonsMilled, 2, localeKey)} t
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {printMode ? null : local ? (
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
            basePath="/engineering/production"
            params={{ shift: shiftParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

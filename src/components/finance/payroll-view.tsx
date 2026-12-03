"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Wallet } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { formatTzs } from "@/lib/hr/format";
import { financeStatusKey, payrollNumber, payrollPeriodLabel } from "@/lib/finance/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PayrollRunRow = {
  id: string;
  seq: number | null;
  year: number;
  month: number;
  status: string;
  employeeCount: number;
  gross: string;
  net: string;
};

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Runs with their totals, counted from the local lines the way the page sums them. */
export function buildPayrollRows(runs: LocalRow[], items: LocalRow[]): PayrollRunRow[] {
  const totals = new Map<string, { count: number; gross: number; net: number }>();
  for (const item of items) {
    const runId = asString(item.runId);
    if (!runId) continue;
    const entry = totals.get(runId) ?? { count: 0, gross: 0, net: 0 };
    entry.count += 1;
    entry.gross += asNumber(item.grossSalary);
    entry.net += asNumber(item.netSalary);
    totals.set(runId, entry);
  }
  return runs
    .map((run) => {
      const id = asString(run.id);
      const entry = totals.get(id) ?? { count: 0, gross: 0, net: 0 };
      return {
        id,
        seq: typeof run.seq === "number" ? run.seq : null,
        year: asNumber(run.year),
        month: asNumber(run.month),
        status: asString(run.status) || "DRAFT",
        employeeCount: entry.count,
        gross: String(Math.round(entry.gross * 100) / 100),
        net: String(Math.round(entry.net * 100) / 100),
      } satisfies PayrollRunRow;
    })
    .sort((a, b) => (a.year === b.year ? b.month - a.month : b.year - a.year));
}

function numberFor(row: PayrollRunRow): string {
  return row.seq === null ? "—" : payrollNumber(row.seq, row.year, row.month);
}

export function PayrollView({
  t,
  localeKey,
  initialRuns,
  canCreate,
}: {
  t: Dictionary;
  localeKey: string;
  initialRuns: PayrollRunRow[];
  canCreate: boolean;
}) {
  const [runs, setRuns] = useState(initialRuns);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet)
    // must not replace the server's runs with an empty register, so the server
    // rows stay and the mirror is read again until it fills.
    const keepServerRows = initialRuns.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [localRuns, items] = await Promise.all([
          bridge.listRecords({ resource: "PayrollRun", limit: 500 }),
          bridge.listRecords({ resource: "PayrollItem", limit: 20000 }),
        ]);
        if (cancelled) return;
        const localRows = buildPayrollRows(localRuns, items);
        if (localRows.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRuns(localRows);
      } catch {
        // The server-rendered register stays visible if the profile is closed.
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRuns.length]);

  const visible = runs;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.finance.payroll.title} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={t.finance.payroll.title}
          description={t.finance.payroll.body}
          backHref="/finance"
          backLabel={t.finance.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/finance/payroll/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.finance.payroll.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <section className="card overflow-hidden">
        {visible.length === 0 ? (
          <EmptyState icon={Wallet} title={t.finance.payroll.empty} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.finance.payroll.runNumber}</Th>
                    <Th>{t.finance.common.period}</Th>
                    <Th align="right">{t.finance.payroll.employeesCount}</Th>
                    <Th align="right">{t.finance.payroll.gross}</Th>
                    <Th align="right">{t.finance.payroll.net}</Th>
                    <Th>{t.finance.common.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((run) => (
                    <Tr key={run.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link href={`/finance/payroll/${run.id}`} className="hover:text-orange-700 hover:underline">
                          {numberFor(run)}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/finance/payroll/${run.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {payrollPeriodLabel(run.year, run.month, localeKey)}
                        </Link>
                      </Td>
                      <Td align="right" className="text-muted">{run.employeeCount}</Td>
                      <Td align="right" className="text-muted">{formatTzs(Number(run.gross))}</Td>
                      <Td align="right" className="font-semibold text-navy">{formatTzs(Number(run.net))}</Td>
                      <Td>
                        <StatusBadge
                          status={financeStatusKey(run.status)}
                          label={t.finance.statuses[run.status as keyof typeof t.finance.statuses] ?? run.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {visible.map((run) => (
                <li key={run.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/finance/payroll/${run.id}`} className="text-[13.5px] font-semibold text-navy">
                        {payrollPeriodLabel(run.year, run.month, localeKey)}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">{numberFor(run)}</p>
                    </div>
                    <StatusBadge
                      status={financeStatusKey(run.status)}
                      label={t.finance.statuses[run.status as keyof typeof t.finance.statuses] ?? run.status}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[12px]">
                    <Badge tone="neutral">
                      {run.employeeCount} {t.finance.payroll.employeesCount}
                    </Badge>
                    <span className="font-semibold tabular-nums text-navy">{formatTzs(Number(run.net))}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

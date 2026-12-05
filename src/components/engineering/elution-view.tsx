"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, FlaskConical, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import {
  elutionNumber,
  engineeringStatusKey,
  formatElutionDateTime,
  formatGrams,
  formatHours,
} from "@/lib/engineering/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["ESTIMATED", "VERIFIED"] as const;
const PAGE_SIZE = 12;

export type ElutionRow = {
  id: string;
  seq: number | null;
  jobDate: string;
  customerName: string;
  machineCode: string;
  startedAt: string | null;
  endedAt: string | null;
  totalHours: string | null;
  responsibleName: string | null;
  estimatedProduct: string;
  actualVerifiedOutput: string | null;
  status: string;
};

export type ElutionFilterState = {
  status: string;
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

function buildLocalRows(
  jobs: LocalRow[],
  machines: LocalRow[],
  employees: LocalRow[],
): ElutionRow[] {
  const machinesById = new Map(machines.map((row) => [asString(row.id), row]));
  const employeesById = new Map(employees.map((row) => [asString(row.id), row]));
  return jobs.map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    jobDate: toDateString(row.jobDate) ?? "",
    customerName: asString(row.customerName),
    machineCode: asString(machinesById.get(asString(row.machineId))?.code) || "—",
    startedAt: toDateString(row.startedAt),
    endedAt: toDateString(row.endedAt),
    totalHours: row.totalHours === null || row.totalHours === undefined ? null : decimalString(row.totalHours),
    responsibleName:
      asString(employeesById.get(asString(row.responsibleEmployeeId))?.fullName) || null,
    estimatedProduct: decimalString(row.estimatedProduct),
    actualVerifiedOutput:
      row.actualVerifiedOutput === null || row.actualVerifiedOutput === undefined
        ? null
        : decimalString(row.actualVerifiedOutput),
    status: asString(row.status) || "ESTIMATED",
  }));
}

export function applyElutionFilters(rows: ElutionRow[], filters: ElutionFilterState): ElutionRow[] {
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .sort((a, b) => b.jobDate.localeCompare(a.jobDate) || b.id.localeCompare(a.id));
}

export function ElutionView({
  t,
  locale,
  initialJobs,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
  reportHref,
  printMode,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialJobs: ElutionRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: ElutionFilterState;
  canCreate: boolean;
  reportHref: string;
  printMode: boolean;
  savedMessage?: string | null;
}) {
  const [filters, setFilters] = useState<ElutionFilterState>(initialFilters);
  const [rows, setRows] = useState(initialJobs);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's records with an empty register, so the page keeps
    // the server rows and looks again until the mirror fills.
    const keepServerRows = initialTotal > 0 || initialJobs.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [jobs, machines, employees] = await Promise.all([
          bridge.listRecords({ resource: "ElutionJob", limit: 5000 }),
          bridge.listRecords({ resource: "Machine", limit: 500 }),
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (jobs.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(jobs, machines, employees));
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
  }, [initialJobs, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyElutionFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const statusParam = filters.status;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.elution.title}
        printTitle={t.engineering.elution.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [
                `${t.engineering.elution.filterStatus}: ${
                  t.engineering.elution.statuses[statusParam as keyof typeof t.engineering.elution.statuses]
                }`,
              ]
            : []
        }
        description={t.engineering.elution.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          <>
            <Link href={reportHref} className={buttonClasses({ variant: "secondary" })}>
              <FileText className="h-4 w-4" aria-hidden />
              {t.engineering.elution.report}
            </Link>
            {canCreate ? (
              <Link href="/engineering/elution/new" className={buttonClasses()}>
                <Plus className="h-4 w-4" aria-hidden />
                {t.engineering.elution.new}
              </Link>
            ) : null}
          </>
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
          name="status"
          defaultValue={statusParam}
          className="sm:w-56"
          aria-label={t.engineering.elution.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setFilters({ status: event.currentTarget.value, page: 1 });
          }}
        >
          <option value="">{t.engineering.elution.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.elution.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/elution" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.elution.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.engineering.elution.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1180px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.elution.number}</Th>
                    <Th>{t.engineering.elution.jobDate}</Th>
                    <Th>{t.engineering.elution.customer}</Th>
                    <Th>{t.engineering.elution.machine}</Th>
                    <Th>{t.engineering.elution.startedAt}</Th>
                    <Th>{t.engineering.elution.endedAt}</Th>
                    <Th align="right">{t.engineering.elution.totalHours}</Th>
                    <Th>{t.engineering.elution.responsible}</Th>
                    <Th align="right">{t.engineering.elution.estimated}</Th>
                    <Th align="right">{t.engineering.elution.actual}</Th>
                    <Th>{t.engineering.elution.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((job) => (
                    <Tr key={job.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/elution/${job.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {job.seq !== null && job.jobDate
                            ? elutionNumber(job.seq, new Date(job.jobDate))
                            : "—"}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {job.jobDate ? formatDay(job.jobDate, localeKey) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/engineering/elution/${job.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {job.customerName}
                        </Link>
                      </Td>
                      <Td className="text-muted">{job.machineCode}</Td>
                      <Td className="whitespace-nowrap text-[12px] text-muted">
                        {job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}
                      </Td>
                      <Td className="whitespace-nowrap text-[12px] text-muted">
                        {job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}
                      </Td>
                      <Td align="right" className="font-semibold tabular-nums">
                        {formatHours(job.totalHours, localeKey)}
                      </Td>
                      <Td className="text-[12.5px]">{job.responsibleName ?? "—"}</Td>
                      <Td align="right">{formatGrams(job.estimatedProduct, localeKey)}</Td>
                      <Td align="right" className="font-semibold">
                        {job.actualVerifiedOutput ? formatGrams(job.actualVerifiedOutput, localeKey) : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(job.status)}
                          label={
                            t.engineering.elution.statuses[
                              job.status as keyof typeof t.engineering.elution.statuses
                            ] ?? job.status
                          }
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((job) => (
                <li key={job.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/elution/${job.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {job.customerName}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {job.machineCode} · {job.jobDate ? formatDay(job.jobDate, localeKey) : "—"}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(job.status)}
                      label={
                        t.engineering.elution.statuses[
                          job.status as keyof typeof t.engineering.elution.statuses
                        ] ?? job.status
                      }
                    />
                  </div>
                  <p className="mt-2 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-muted">{t.engineering.elution.estimated}</span>
                    <span className="font-semibold tabular-nums text-navy">
                      {formatGrams(job.estimatedProduct, localeKey)}
                    </span>
                  </p>
                  {job.actualVerifiedOutput ? (
                    <p className="mt-1 flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="text-muted">{t.engineering.elution.actual}</span>
                      <span className="font-semibold tabular-nums text-success">
                        {formatGrams(job.actualVerifiedOutput, localeKey)}
                      </span>
                    </p>
                  ) : null}
                  <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-[11.5px]">
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.startedAt}</dt>
                      <dd className="text-right font-medium">
                        {job.startedAt ? formatElutionDateTime(job.startedAt, localeKey) : "—"}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.endedAt}</dt>
                      <dd className="text-right font-medium">
                        {job.endedAt ? formatElutionDateTime(job.endedAt, localeKey) : "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.totalHours}</dt>
                      <dd className="font-semibold tabular-nums">{formatHours(job.totalHours, localeKey)}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-muted">{t.engineering.elution.responsible}</dt>
                      <dd className="text-right font-medium">{job.responsibleName ?? "—"}</dd>
                    </div>
                  </dl>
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
            basePath="/engineering/elution"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

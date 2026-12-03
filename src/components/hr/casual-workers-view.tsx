"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, HardHat, Plus, Search } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { casualNumber, formatDay, formatTzs, hrStatusKey } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type CasualListRow = {
  id: string;
  seq: number | null;
  fullName: string;
  phone: string;
  departmentId: string;
  departmentName: string;
  departmentNameSw: string;
  dailyRate: number;
  startDate: string | null;
  status: string;
  assignments: number;
};

export type CasualFilterState = {
  q: string;
  status: "ACTIVE" | "INACTIVE" | "ALL";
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
  workers: LocalRow[],
  assignments: LocalRow[],
  departments: LocalRow[],
): CasualListRow[] {
  const departmentMap = new Map(departments.map((row) => [asString(row.id), row]));
  const counts = new Map<string, number>();
  for (const assignment of assignments) {
    const workerId = asString(assignment.workerId);
    counts.set(workerId, (counts.get(workerId) ?? 0) + 1);
  }
  return workers.map((row) => {
    const department = departmentMap.get(asString(row.departmentId));
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      fullName: asString(row.fullName),
      phone: asString(row.phone),
      departmentId: asString(row.departmentId),
      departmentName: asString(department?.name) || "—",
      departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
      dailyRate: Number(row.dailyRate ?? 0),
      startDate: toDateString(row.startDate),
      status: asString(row.status) || "ACTIVE",
      assignments: counts.get(asString(row.id)) ?? 0,
    };
  });
}

export function applyCasualFilters(rows: CasualListRow[], filters: CasualFilterState): CasualListRow[] {
  const query = filters.q.trim().toLowerCase();
  const seqMatch = /^ks[- ]?cw[- ]?0*(\d+)$/i.exec(query)?.[1] ?? (/^0*\d+$/.test(query) ? query : null);
  return rows
    .filter((row) => filters.status === "ALL" || row.status === filters.status)
    .filter((row) => {
      if (!query) return true;
      if (seqMatch !== null && String(row.seq ?? "") === String(Number(seqMatch))) return true;
      return row.fullName.toLowerCase().includes(query) || row.phone.includes(filters.q.trim());
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status.localeCompare(b.status);
      return a.fullName.localeCompare(b.fullName);
    });
}

const PAGE_SIZE = 12;

export function CasualWorkersView({
  t,
  locale,
  initialWorkers,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialWorkers: CasualListRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: CasualFilterState;
  canCreate: boolean;
}) {
  const [filters, setFilters] = useState<CasualFilterState>(initialFilters);
  const [draft, setDraft] = useState<CasualFilterState>(initialFilters);
  const [rows, setRows] = useState(initialWorkers);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const readLocal = async (): Promise<void> => {
      try {
        const [workers, assignments, departmentRows] = await Promise.all([
          bridge.listRecords({ resource: "CasualWorker", limit: 5000 }),
          bridge.listRecords({ resource: "CasualAssignment", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
        ]);
        if (cancelled) return;
        // An empty mirror is what a desktop has before its first snapshot
        // arrives. Publishing it as the register reported "no results" for a
        // company that does have casual workers, so keep the server rows and
        // keep checking until the local copy catches up.
        if (workers.length === 0 && initialTotal > 0 && attempt < 100) {
          attempt += 1;
          retry = setTimeout(() => void readLocal(), 3000);
          return;
        }
        setRows(buildLocalRows(workers, assignments, departmentRows));
        setLocal(true);
      } catch {
        // Keep the server-rendered list when the local profile is unavailable.
      }
    };

    void readLocal();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [initialTotal]);

  const filtered = useMemo(() => (local ? applyCasualFilters(rows, filters) : rows), [rows, filters, local]);
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const status = filters.status;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.casual.title}
        printTitle={t.management.casual.title}
        printLabel={t.common.print}
        printFilters={[]}
        description={t.management.casual.body}
        actions={
          canCreate ? (
            <Link href="/management/casual-workers/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.casual.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
        onSubmit={(event) => {
          if (!local) return;
          event.preventDefault();
          setFilters({ ...draft, page: 1 });
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/60" aria-hidden />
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
          name="status"
          defaultValue={draft.status}
          onChange={(event) =>
            setDraft((current) => ({ ...current, status: event.target.value as CasualFilterState["status"] }))
          }
          className="sm:w-48"
          aria-label={t.management.fields.status}
        >
          <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
          <option value="INACTIVE">{t.management.statuses.INACTIVE}</option>
          <option value="ALL">{t.common.all}</option>
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/casual-workers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.casual.title}
          </p>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={HardHat} title={t.management.casual.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.casual.number}</Th>
                    <Th>{t.management.fields.fullName}</Th>
                    <Th>{t.management.fields.department}</Th>
                    <Th align="right">{t.management.casual.dailyRate}</Th>
                    <Th>{t.management.fields.startDate}</Th>
                    <Th>{t.management.casual.totalAssignments}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((worker) => (
                    <Tr key={worker.id}>
                      <Td className="font-mono text-[11.5px] text-muted">
                        {worker.seq !== null ? casualNumber(worker.seq) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/casual-workers/${worker.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {worker.fullName}
                        </Link>
                        <span className="block text-[11px] text-muted">{worker.phone}</span>
                      </Td>
                      <Td>{locale === "sw" ? worker.departmentNameSw : worker.departmentName}</Td>
                      <Td align="right" className="whitespace-nowrap">{formatTzs(worker.dailyRate)}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {worker.startDate ? formatDay(worker.startDate, localeKey) : "—"}
                      </Td>
                      <Td>{worker.assignments}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(worker.status)}
                          label={
                            t.management.statuses[worker.status as keyof typeof t.management.statuses] ??
                            worker.status
                          }
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/casual-workers/${worker.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.management.casual.view}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((worker) => (
                <li key={worker.id}>
                  <Link href={`/management/casual-workers/${worker.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{worker.fullName}</p>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {worker.seq !== null ? casualNumber(worker.seq) : "—"} · {worker.phone}
                        </p>
                      </div>
                      <StatusBadge
                        status={hrStatusKey(worker.status)}
                        label={
                          t.management.statuses[worker.status as keyof typeof t.management.statuses] ??
                          worker.status
                        }
                      />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {locale === "sw" ? worker.departmentNameSw : worker.departmentName} ·{" "}
                      {formatTzs(worker.dailyRate)}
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
            basePath="/management/casual-workers"
            params={{ q: initialFilters.q, status, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Wrench } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { machineNumber, machineStatusKey } from "@/lib/engineering/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;
const PAGE_SIZE = 12;

export type MachineListRow = {
  id: string;
  seq: number | null;
  name: string;
  category: string;
  location: string | null;
  status: string;
  commissionedAt: string | null;
};

export type MachineFilterState = {
  status: string;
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

function buildLocalRows(machines: LocalRow[]): MachineListRow[] {
  return machines.map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    name: asString(row.name),
    category: asString(row.category) || "OTHER",
    location: typeof row.location === "string" && row.location ? row.location : null,
    status: asString(row.status) || "OPERATIONAL",
    commissionedAt: toDateString(row.commissionedAt),
  }));
}

export function applyMachineFilters(
  rows: MachineListRow[],
  filters: MachineFilterState,
): MachineListRow[] {
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function MachineryView({
  t,
  locale,
  initialMachines,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialMachines: MachineListRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: MachineFilterState;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [filters, setFilters] = useState<MachineFilterState>(initialFilters);
  const [rows, setRows] = useState(initialMachines);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's register with an empty one, so the page keeps
    // the server rows and looks again until the mirror fills.
    const keepServerRows = initialTotal > 0 || initialMachines.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const machines = await bridge.listRecords({ resource: "Machine", limit: 5000 });
        if (cancelled) return;
        if (machines.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(machines));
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
  }, [initialMachines, initialTotal]);

  const filtered = useMemo(
    () => (local ? applyMachineFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const statusParam = filters.status;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.machines.title}
        printTitle={t.engineering.machines.title}
        printLabel={t.common.print}
        printFilters={
          statusParam
            ? [
                `${t.engineering.machines.filterStatus}: ${
                  t.engineering.machines.statuses[statusParam as keyof typeof t.engineering.machines.statuses]
                }`,
              ]
            : []
        }
        description={t.engineering.machines.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canCreate ? (
            <Link href="/engineering/machinery/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.machines.new}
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
          name="status"
          defaultValue={statusParam}
          className="sm:w-56"
          aria-label={t.engineering.machines.filterStatus}
          onChange={(event) => {
            if (!local) return;
            const next = event.currentTarget.value;
            setFilters({ status: next, page: 1 });
          }}
        >
          <option value="">{t.engineering.machines.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.machines.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/machinery" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.machines.totalMachines}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Wrench} title={t.engineering.machines.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.engineering.machines.code}</Th>
                    <Th>{t.engineering.machines.name}</Th>
                    <Th>{t.engineering.machines.category}</Th>
                    <Th>{t.engineering.machines.location}</Th>
                    <Th>{t.engineering.machines.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((machine) => (
                    <Tr key={machine.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {machine.seq !== null ? machineNumber(machine.seq) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/engineering/machinery/${machine.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {machine.name}
                        </Link>
                        {machine.commissionedAt ? (
                          <p className="mt-0.5 text-[11px] text-muted">
                            {formatDay(machine.commissionedAt, localeKey)}
                          </p>
                        ) : null}
                      </Td>
                      <Td className="text-muted">
                        {t.engineering.machines.categories[
                          machine.category as keyof typeof t.engineering.machines.categories
                        ] ?? machine.category}
                      </Td>
                      <Td className="text-muted">{machine.location ?? "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={machineStatusKey(machine.status)}
                          label={
                            t.engineering.machines.statuses[
                              machine.status as keyof typeof t.engineering.machines.statuses
                            ] ?? machine.status
                          }
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/engineering/machinery/${machine.id}`}
                          className="text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                        >
                          {t.engineering.machines.view}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((machine) => (
                <li key={machine.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/machinery/${machine.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {machine.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {machine.seq !== null ? machineNumber(machine.seq) : "—"}
                      </p>
                    </div>
                    <StatusBadge
                      status={machineStatusKey(machine.status)}
                      label={
                        t.engineering.machines.statuses[
                          machine.status as keyof typeof t.engineering.machines.statuses
                        ] ?? machine.status
                      }
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.engineering.machines.categories[
                      machine.category as keyof typeof t.engineering.machines.categories
                    ] ?? machine.category}
                    {machine.location ? ` · ${machine.location}` : ""}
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
            basePath="/engineering/machinery"
            params={{ status: statusParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

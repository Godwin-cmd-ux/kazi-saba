"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, ShieldAlert } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { Badge, StatusBadge, type BadgeTone } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { formatDay } from "@/lib/hr/format";
import { engineeringStatusKey, safetyNumber } from "@/lib/engineering/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const STATUSES = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const RISKS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const PAGE_SIZE = 15;

const riskTones: Record<string, BadgeTone> = {
  LOW: "neutral",
  MEDIUM: "info",
  HIGH: "warning",
  CRITICAL: "danger",
};

export type SafetyRow = {
  id: string;
  seq: number | null;
  inspectionDate: string;
  area: string;
  machineCode: string | null;
  inspectionType: string;
  riskLevel: string;
  status: string;
};

export type SafetyFilterState = {
  status: string;
  risk: string;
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

function buildLocalRows(inspections: LocalRow[], machines: LocalRow[]): SafetyRow[] {
  const machinesById = new Map(machines.map((row) => [asString(row.id), row]));
  return inspections.map((row) => {
    const machineId = asString(row.machineId);
    const machine = machineId ? machinesById.get(machineId) : undefined;
    return {
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      inspectionDate: toDateString(row.inspectionDate) ?? "",
      area: asString(row.area),
      machineCode: machine ? asString(machine.code) || null : null,
      inspectionType: asString(row.inspectionType) || "ROUTINE",
      riskLevel: asString(row.riskLevel) || "LOW",
      status: asString(row.status) || "OPEN",
    };
  });
}

export function applySafetyFilters(rows: SafetyRow[], filters: SafetyFilterState): SafetyRow[] {
  return rows
    .filter((row) => !filters.status || row.status === filters.status)
    .filter((row) => !filters.risk || row.riskLevel === filters.risk)
    .sort((a, b) => b.inspectionDate.localeCompare(a.inspectionDate) || b.id.localeCompare(a.id));
}

export function SafetyView({
  t,
  locale,
  initialInspections,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
  printMode,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialInspections: SafetyRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: SafetyFilterState;
  canCreate: boolean;
  printMode: boolean;
  savedMessage?: string | null;
}) {
  const [filters, setFilters] = useState<SafetyFilterState>(initialFilters);
  const [rows, setRows] = useState(initialInspections);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty local mirror (a profile whose snapshot has not arrived yet) must
    // not replace the server's records with an empty register, so the page keeps
    // the server rows and looks again until the mirror fills.
    const keepServerRows = initialTotal > 0 || initialInspections.length > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const [inspections, machines] = await Promise.all([
          bridge.listRecords({ resource: "SafetyInspection", limit: 5000 }),
          bridge.listRecords({ resource: "Machine", limit: 500 }),
        ]);
        if (cancelled) return;
        if (inspections.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalRows(inspections, machines));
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
  }, [initialInspections, initialTotal]);

  const filtered = useMemo(
    () => (local ? applySafetyFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const statusParam = filters.status;
  const riskParam = filters.risk;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}
      <ReportPageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.safety.title}
        printTitle={t.engineering.safety.title}
        printLabel={t.common.print}
        printFilters={[
          ...(statusParam
            ? [
                `${t.engineering.safety.filterStatus}: ${
                  t.engineering.safety.statuses[statusParam as keyof typeof t.engineering.safety.statuses]
                }`,
              ]
            : []),
          ...(riskParam
            ? [
                `${t.engineering.safety.filterRisk}: ${
                  t.engineering.safety.risks[riskParam as keyof typeof t.engineering.safety.risks]
                }`,
              ]
            : []),
        ]}
        description={t.engineering.safety.body}
        backHref="/engineering"
        backLabel={t.engineering.back}
        actions={
          canCreate ? (
            <Link href="/engineering/safety/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.engineering.safety.new}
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
          className="sm:w-48"
          aria-label={t.engineering.safety.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setFilters((current) => ({ ...current, status: event.currentTarget.value, page: 1 }));
          }}
        >
          <option value="">{t.engineering.safety.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {t.engineering.safety.statuses[status]}
            </option>
          ))}
        </Select>
        <Select
          name="risk"
          defaultValue={riskParam}
          className="sm:w-48"
          aria-label={t.engineering.safety.filterRisk}
          onChange={(event) => {
            if (!local) return;
            setFilters((current) => ({ ...current, risk: event.currentTarget.value, page: 1 }));
          }}
        >
          <option value="">{t.engineering.safety.allRisks}</option>
          {RISKS.map((risk) => (
            <option key={risk} value={risk}>
              {t.engineering.safety.risks[risk]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/engineering/safety" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {t.engineering.safety.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ShieldAlert} title={t.engineering.safety.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{t.engineering.safety.number}</Th>
                    <Th>{t.engineering.safety.inspectionDate}</Th>
                    <Th>{t.engineering.safety.area}</Th>
                    <Th>{t.engineering.safety.machine}</Th>
                    <Th>{t.engineering.safety.type}</Th>
                    <Th>{t.engineering.safety.risk}</Th>
                    <Th>{t.engineering.machines.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((inspection) => (
                    <Tr key={inspection.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/engineering/safety/${inspection.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {inspection.seq !== null && inspection.inspectionDate
                            ? safetyNumber(inspection.seq, new Date(inspection.inspectionDate))
                            : "—"}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {inspection.inspectionDate ? formatDay(inspection.inspectionDate, localeKey) : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/engineering/safety/${inspection.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {inspection.area}
                        </Link>
                      </Td>
                      <Td className="text-muted">{inspection.machineCode ?? "—"}</Td>
                      <Td className="text-muted">
                        {t.engineering.safety.types[
                          inspection.inspectionType as keyof typeof t.engineering.safety.types
                        ] ?? inspection.inspectionType}
                      </Td>
                      <Td>
                        <Badge tone={riskTones[inspection.riskLevel] ?? "neutral"} dot>
                          {t.engineering.safety.risks[
                            inspection.riskLevel as keyof typeof t.engineering.safety.risks
                          ] ?? inspection.riskLevel}
                        </Badge>
                      </Td>
                      <Td>
                        <StatusBadge
                          status={engineeringStatusKey(inspection.status)}
                          label={
                            t.engineering.safety.statuses[
                              inspection.status as keyof typeof t.engineering.safety.statuses
                            ] ?? inspection.status
                          }
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((inspection) => (
                <li key={inspection.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/engineering/safety/${inspection.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {inspection.area}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {inspection.inspectionDate ? formatDay(inspection.inspectionDate, localeKey) : "—"}
                        {inspection.machineCode ? ` · ${inspection.machineCode}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      status={engineeringStatusKey(inspection.status)}
                      label={
                        t.engineering.safety.statuses[
                          inspection.status as keyof typeof t.engineering.safety.statuses
                        ] ?? inspection.status
                      }
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={riskTones[inspection.riskLevel] ?? "neutral"} dot>
                      {t.engineering.safety.risks[
                        inspection.riskLevel as keyof typeof t.engineering.safety.risks
                      ] ?? inspection.riskLevel}
                    </Badge>
                    <span className="text-[11.5px] text-muted">
                      {t.engineering.safety.types[
                        inspection.inspectionType as keyof typeof t.engineering.safety.types
                      ] ?? inspection.inspectionType}
                    </span>
                  </div>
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
            basePath="/engineering/safety"
            params={{ status: statusParam, risk: riskParam, page: String(page) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

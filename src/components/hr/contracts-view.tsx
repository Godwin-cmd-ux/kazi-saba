"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, FileText, Plus, Search } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import {
  contractExpiryLabel,
  contractNumber,
  formatDay,
  hrStatusKey,
  isExpiringSoon,
  todayUtc,
} from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type ContractListRow = {
  id: string;
  seq: number | null;
  employeeId: string;
  employeeName: string;
  version: number;
  startDate: string | null;
  endDate: string | null;
  status: string;
};

export type ContractFilterState = {
  q: string;
  status: "ACTIVE" | "RENEWED" | "TERMINATED" | "ALL";
  expiring: boolean;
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

function buildLocalRows(contracts: LocalRow[], employees: LocalRow[]): ContractListRow[] {
  const employeeMap = new Map(employees.map((row) => [asString(row.id), row]));
  return contracts.map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    employeeId: asString(row.employeeId),
    employeeName: asString(employeeMap.get(asString(row.employeeId))?.fullName) || "—",
    version: Number(row.version ?? 1),
    startDate: toDateString(row.startDate),
    endDate: toDateString(row.endDate),
    status: asString(row.status) || "ACTIVE",
  }));
}

function withinExpiryWindow(endDate: string | null): boolean {
  if (!endDate) return false;
  const today = todayUtc().getTime();
  const end = new Date(endDate).getTime();
  return end >= today && end <= today + 60 * 86_400_000;
}

export function applyContractFilters(rows: ContractListRow[], filters: ContractFilterState): ContractListRow[] {
  const query = filters.q.trim().toLowerCase();
  const seqMatch = /^ks[- ]?ctr[- ]?[0-9-]*?0*(\d+)$/i.exec(query)?.[1] ?? (/^\d+$/.test(query) ? query : null);
  const status = filters.expiring ? "ACTIVE" : filters.status;
  return rows
    .filter((row) => status === "ALL" || row.status === status)
    .filter((row) => !filters.expiring || withinExpiryWindow(row.endDate))
    .filter((row) => {
      if (!query) return true;
      if (seqMatch !== null && String(row.seq ?? "") === String(Number(seqMatch))) return true;
      return row.employeeName.toLowerCase().includes(query);
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status.localeCompare(b.status);
      return (b.startDate ?? "").localeCompare(a.startDate ?? "");
    });
}

const PAGE_SIZE = 12;

export function ContractsView({
  t,
  locale,
  initialContracts,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialContracts: ContractListRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: ContractFilterState;
  canCreate: boolean;
}) {
  const [filters, setFilters] = useState<ContractFilterState>(initialFilters);
  const [draft, setDraft] = useState<ContractFilterState>(initialFilters);
  const [rows, setRows] = useState(initialContracts);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    // The mirror is filled after the page renders. Replacing the server rows
    // with an empty mirror showed "no results" for a register that has rows.
    async function readLocal() {
      try {
        const [contracts, employees] = await Promise.all([
          bridge!.listRecords({ resource: "EmploymentContract", limit: 5000 }),
          bridge!.listRecords({ resource: "Employee", limit: 5000 }),
        ]);
        if (cancelled) return;
        const next = buildLocalRows(contracts, employees);
        if (next.length === 0 && initialTotal > 0 && attempt < 100) {
          attempt += 1;
          timer = setTimeout(() => void readLocal(), 3000);
          return;
        }
        setRows(next);
        setLocal(true);
      } catch {
        // Keep server-rendered rows if the local profile is unavailable.
      }
    }

    void readLocal();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialTotal]);

  const filtered = useMemo(
    () => (local ? applyContractFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local ? filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;
  const status = filters.expiring ? "ACTIVE" : filters.status;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={t.management.contracts.title}
        printTitle={t.management.contracts.title}
        printLabel={t.common.print}
        printFilters={[]}
        description={t.management.contracts.body}
        actions={
          canCreate ? (
            <Link href="/management/contracts/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {t.management.contracts.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="print-hidden card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5"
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
            setDraft((current) => ({
              ...current,
              status: event.target.value as ContractFilterState["status"],
            }))
          }
          className="lg:w-48"
          aria-label={t.management.contracts.statusFilter}
        >
          <option value="ACTIVE">{t.management.statuses.ACTIVE}</option>
          <option value="RENEWED">{t.management.statuses.RENEWED}</option>
          <option value="TERMINATED">{t.management.statuses.TERMINATED}</option>
          <option value="ALL">{t.common.all}</option>
        </Select>
        <label className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] font-medium text-ink">
          <input
            type="checkbox"
            name="filter"
            value="expiring"
            checked={draft.expiring}
            onChange={(event) => setDraft((current) => ({ ...current, expiring: event.target.checked }))}
            className="h-4 w-4 rounded border-line accent-orange-600"
          />
          {t.management.contracts.expiringFilter}
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/management/contracts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
      </form>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.management.contracts.title}
          </p>
          {filters.expiring ? (
            <Badge tone="warning" dot>
              {t.management.contracts.expiringFilter}
            </Badge>
          ) : null}
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={FileText} title={t.management.contracts.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{t.management.contracts.number}</Th>
                    <Th>{t.management.contracts.employee}</Th>
                    <Th>{t.management.contracts.version}</Th>
                    <Th>{t.management.contracts.start}</Th>
                    <Th>{t.management.contracts.end}</Th>
                    <Th>{t.management.contracts.expires}</Th>
                    <Th>{t.management.fields.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((contract) => (
                    <Tr key={contract.id}>
                      <Td className="font-mono text-[11.5px] text-muted">
                        {contract.seq !== null && contract.startDate
                          ? contractNumber(contract.seq, contract.startDate)
                          : "—"}
                      </Td>
                      <Td>
                        <Link
                          href={`/management/employees/${contract.employeeId}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {contract.employeeName}
                        </Link>
                      </Td>
                      <Td>v{contract.version}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.startDate ? formatDay(contract.startDate, localeKey) : "—"}
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
                      </Td>
                      <Td>
                        {isExpiringSoon(contract.endDate ? new Date(contract.endDate) : null) ? (
                          <StatusBadge status="pending" label={t.management.contracts.expiring} />
                        ) : (
                          <span className="text-[11.5px] text-muted">
                            {contractExpiryLabel(contract.endDate ? new Date(contract.endDate) : null, {
                              noEnd: t.management.contracts.noEnd,
                              daysLeft: t.management.contracts.daysLeft,
                            })}
                          </span>
                        )}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(contract.status)}
                          label={
                            t.management.statuses[contract.status as keyof typeof t.management.statuses] ??
                            contract.status
                          }
                        />
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/contracts/${contract.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Eye className="h-4 w-4" aria-hidden />
                          {t.common.open}
                        </Link>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((contract) => (
                <li key={contract.id}>
                  <Link href={`/management/contracts/${contract.id}`} className="block px-5 py-4 hover:bg-canvas/50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy">{contract.employeeName}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {contract.seq !== null && contract.startDate
                            ? contractNumber(contract.seq, contract.startDate)
                            : "—"}{" "}
                          · v{contract.version}
                        </p>
                      </div>
                      <StatusBadge
                        status={hrStatusKey(contract.status)}
                        label={
                          t.management.statuses[contract.status as keyof typeof t.management.statuses] ??
                          contract.status
                        }
                      />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {contract.startDate ? formatDay(contract.startDate, localeKey) : "—"} –{" "}
                      {contract.endDate ? formatDay(contract.endDate, localeKey) : t.management.contracts.noEnd}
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
            basePath="/management/contracts"
            params={{
              q: initialFilters.q,
              status,
              filter: initialFilters.expiring ? "expiring" : "",
              page: String(page),
            }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        )}
      </section>
    </div>
  );
}

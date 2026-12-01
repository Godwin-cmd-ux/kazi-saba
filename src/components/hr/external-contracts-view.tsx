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
import { formatDay, formatTzs, hrStatusKey, isExpiringSoon, todayUtc } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type ExternalContractListRow = {
  id: string;
  seq: number | null;
  reference: string;
  title: string;
  externalParty: string;
  category: string;
  startDate: string | null;
  endDate: string | null;
  valueTzs: string | null;
  status: string;
  createdAt: string | null;
};

export type ExternalContractFilterState = {
  q: string;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "TERMINATED" | "ARCHIVED" | "ALL";
  category: string;
  expiring: boolean;
  page: number;
};

const PAGE_SIZE = 15;
const CATEGORIES = ["SUPPLIER", "CONTRACTOR", "SERVICE_PROVIDER", "CONSULTANT", "PARTNER", "OTHER"] as const;
const STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "TERMINATED", "ARCHIVED", "ALL"] as const;

type LocalRow = Record<string, unknown>;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function buildLocalRows(rows: LocalRow[]): ExternalContractListRow[] {
  return rows.map((row) => ({
    id: asString(row.id),
    seq: typeof row.seq === "number" ? row.seq : null,
    reference: asString(row.reference),
    title: asString(row.title),
    externalParty: asString(row.externalParty),
    category: asString(row.category) || "OTHER",
    startDate: toDateString(row.startDate),
    endDate: toDateString(row.endDate),
    valueTzs: row.valueTzs === null || row.valueTzs === undefined ? null : String(row.valueTzs),
    status: asString(row.status) || "DRAFT",
    createdAt: toDateString(row.createdAt),
  }));
}

function withinExpiryWindow(endDate: string | null): boolean {
  if (!endDate) return false;
  const today = todayUtc().getTime();
  const end = new Date(endDate).getTime();
  return end >= today && end <= today + 60 * 86_400_000;
}

export function applyExternalContractFilters(
  rows: ExternalContractListRow[],
  filters: ExternalContractFilterState,
): ExternalContractListRow[] {
  const query = filters.q.trim().toLowerCase();
  const status = filters.expiring ? "ACTIVE" : filters.status;
  return rows
    .filter((row) => status === "ALL" || row.status === status)
    .filter((row) => !filters.category || row.category === filters.category)
    .filter((row) => !filters.expiring || withinExpiryWindow(row.endDate))
    .filter((row) => {
      if (!query) return true;
      return (
        row.title.toLowerCase().includes(query) ||
        row.reference.toLowerCase().includes(query) ||
        row.externalParty.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status.localeCompare(b.status);
      const endA = a.endDate ?? "9999-12-31";
      const endB = b.endDate ?? "9999-12-31";
      if (endA !== endB) return endA.localeCompare(endB);
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function ExternalContractsView({
  t,
  locale,
  initialContracts,
  initialTotal,
  initialPage,
  initialFilters,
  canCreate,
  print,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialContracts: ExternalContractListRow[];
  initialTotal: number;
  initialPage: number;
  initialFilters: ExternalContractFilterState;
  canCreate: boolean;
  print: boolean;
}) {
  const x = t.management.externalContracts;
  const [filters, setFilters] = useState<ExternalContractFilterState>(initialFilters);
  const [draft, setDraft] = useState<ExternalContractFilterState>(initialFilters);
  const [rows, setRows] = useState(initialContracts);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const contracts = await bridge.listRecords({ resource: "ExternalContract", limit: 5000 });
        if (cancelled) return;
        setRows(buildLocalRows(contracts));
        setLocal(true);
      } catch {
        // Keep the server-rendered rows if the local profile is unavailable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () => (local ? applyExternalContractFilters(rows, filters) : rows),
    [rows, filters, local],
  );
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = local ? Math.min(filters.page, totalPages) : initialPage;
  const pageRows = local
    ? print
      ? filtered
      : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : rows;
  const status = filters.expiring ? "ACTIVE" : filters.status;
  const filterLabels = [
    filters.q ? `${x.search}: ${filters.q}` : "",
    `${x.status}: ${
      status === "ALL"
        ? t.common.all
        : x.statuses[status as keyof typeof x.statuses] ?? status
    }`,
    filters.category ? `${x.category}: ${x.categories[filters.category as keyof typeof x.categories]}` : "",
    filters.expiring ? x.expiringFilter : "",
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <ReportPageHeader
        eyebrow={t.management.eyebrow}
        title={x.title}
        printTitle={x.title}
        printLabel={t.common.print}
        printFilters={filterLabels}
        description={x.body}
        actions={
          canCreate ? (
            <Link href="/management/external-contracts/new" className={buttonClasses()}>
              <Plus className="h-4 w-4" aria-hidden />
              {x.new}
            </Link>
          ) : null
        }
      />

      <form
        method="get"
        className="card print-hidden flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:p-5"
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
            placeholder={x.search}
            aria-label={x.search}
            className="pl-9"
          />
        </div>
        <Select
          name="status"
          defaultValue={draft.status}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              status: event.target.value as ExternalContractFilterState["status"],
            }))
          }
          aria-label={x.status}
          className="lg:w-44"
        >
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {value === "ALL" ? t.common.all : x.statuses[value]}
            </option>
          ))}
        </Select>
        <Select
          name="category"
          defaultValue={draft.category}
          onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
          aria-label={x.category}
          className="lg:w-52"
        >
          <option value="">{t.common.all}</option>
          {CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {x.categories[value]}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-[12.5px] font-medium">
          <input
            type="checkbox"
            name="expiring"
            value="1"
            checked={draft.expiring}
            onChange={(event) => setDraft((current) => ({ ...current, expiring: event.target.checked }))}
            className="h-4 w-4 accent-orange-600"
          />
          {x.expiringFilter}
        </label>
        <button type="submit" className={buttonClasses({ variant: "navy" })}>
          {t.common.apply}
        </button>
        <Link href="/management/external-contracts" className={buttonClasses({ variant: "secondary" })}>
          {t.common.clear}
        </Link>
      </form>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="text-[12.5px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {x.title}
          </p>
          {filters.expiring ? (
            <Badge tone="warning" dot>
              {x.expiringFilter}
            </Badge>
          ) : null}
        </div>
        {pageRows.length === 0 ? (
          <EmptyState icon={FileText} title={x.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table>
                <thead>
                  <tr>
                    <Th>{x.reference}</Th>
                    <Th>{x.titleLabel}</Th>
                    <Th>{x.externalParty}</Th>
                    <Th>{x.category}</Th>
                    <Th>{x.start}</Th>
                    <Th>{x.end}</Th>
                    <Th align="right">{x.value}</Th>
                    <Th>{x.status}</Th>
                    <Th align="right" className="print-hidden">{t.common.actions}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((contract) => (
                    <Tr key={contract.id}>
                      <Td className="font-mono text-[11px] text-muted">{contract.reference}</Td>
                      <Td>
                        <Link
                          href={`/management/external-contracts/${contract.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {contract.title}
                        </Link>
                      </Td>
                      <Td>{contract.externalParty}</Td>
                      <Td>{x.categories[contract.category as keyof typeof x.categories] ?? contract.category}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.startDate ? formatDay(contract.startDate, localeKey) : "—"}
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}
                      </Td>
                      <Td align="right">{contract.valueTzs ? formatTzs(contract.valueTzs) : "—"}</Td>
                      <Td>
                        <StatusBadge
                          status={hrStatusKey(contract.status)}
                          label={x.statuses[contract.status as keyof typeof x.statuses] ?? contract.status}
                        />
                        {isExpiringSoon(contract.endDate ? new Date(contract.endDate) : null) &&
                        contract.status === "ACTIVE" ? (
                          <span className="ml-1 text-[10px] font-semibold text-warning">{x.expiring}</span>
                        ) : null}
                      </Td>
                      <Td align="right" className="print-hidden">
                        <Link
                          href={`/management/external-contracts/${contract.id}`}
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
                  <Link href={`/management/external-contracts/${contract.id}`} className="block px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-navy">{contract.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {contract.reference} · {contract.externalParty}
                        </p>
                      </div>
                      <StatusBadge
                        status={hrStatusKey(contract.status)}
                        label={x.statuses[contract.status as keyof typeof x.statuses] ?? contract.status}
                      />
                    </div>
                    <p className="mt-2 text-[11.5px] text-muted">
                      {contract.startDate ? formatDay(contract.startDate, localeKey) : "—"} –{" "}
                      {contract.endDate ? formatDay(contract.endDate, localeKey) : x.noEnd}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {!print ? (
          local ? (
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
              basePath="/management/external-contracts"
              params={{
                q: initialFilters.q,
                status,
                category: initialFilters.category,
                expiring: initialFilters.expiring ? "1" : "",
              }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          )
        ) : null}
      </section>
    </div>
  );
}

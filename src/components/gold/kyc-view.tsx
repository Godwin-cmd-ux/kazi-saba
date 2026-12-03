"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UserCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { goldStatusKey, kycNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;
const STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;

export type KycListRow = {
  id: string;
  seq: number | null;
  legalName: string;
  idType: string;
  idNumber: string;
  phone: string;
  riskRating: string;
  status: string;
  createdAt: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Rebuilds the seller register from the local snapshot rows. */
export function buildLocalKycRows(rows: Record<string, unknown>[]): KycListRow[] {
  return rows
    .map((row) => ({
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      legalName: asString(row.legalName),
      idType: asString(row.idType) || "NIDA",
      idNumber: asString(row.idNumber),
      phone: asString(row.phone),
      riskRating: asString(row.riskRating) || "MEDIUM",
      status: asString(row.status) || "PENDING",
      createdAt: asString(row.createdAt),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function filterKycRows(rows: KycListRow[], status: string, query: string): KycListRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (status && row.status !== status) return false;
    if (!needle) return true;
    return [row.legalName, row.idNumber, row.phone].some((value) =>
      value.toLowerCase().includes(needle),
    );
  });
}

export function KycView({
  t,
  locale,
  canCreate,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  initialQuery,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  canCreate: boolean;
  initialRows: KycListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  initialQuery: string;
  printMode: boolean;
}) {
  const k = t.gold.kyc;
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const kycs = await bridge.listRecords({ resource: "SellerKyc", limit: 5000 });
        if (cancelled) return;
        setRows(buildLocalKycRows(kycs));
        setLocal(true);
      } catch {
        // Keep the server-rendered register when no local profile is open.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = local ? filterKycRows(rows, statusFilter, query) : rows;
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={k.title}
        printLabel={t.common.print}
        printFilters={[
          ...(statusFilter ? [`${k.filterStatus}: ${k.statuses[statusFilter as (typeof STATUSES)[number]]}`] : []),
          ...(query ? [query] : []),
        ]}
        eyebrow={t.gold.eyebrow}
        title={k.title}
        description={k.body}
        backHref="/gold"
        backLabel={t.gold.back}
        actions={
          canCreate ? (
            <Link href="/gold/kyc/new" className={buttonClasses()}>
              {k.new}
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
          setPage(1);
        }}
      >
        <Input
          name="q"
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            if (local) setPage(1);
          }}
          placeholder={k.searchPlaceholder}
          aria-label={k.searchPlaceholder}
          className="sm:max-w-xs"
        />
        <Select
          name="status"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.currentTarget.value);
            if (local) setPage(1);
          }}
          className="sm:w-56"
          aria-label={k.filterStatus}
        >
          <option value="">{k.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {k.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/kyc" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {k.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={UserCheck} title={k.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{k.legalName}</Th>
                    <Th>{k.idType}</Th>
                    <Th>{k.riskRating}</Th>
                    <Th>{k.phone}</Th>
                    <Th>{k.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <Link
                          href={`/gold/kyc/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.legalName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          {row.seq ? kycNumber(row.seq) : "—"}
                        </p>
                      </Td>
                      <Td className="text-muted">
                        {t.gold.idTypes[row.idType as keyof typeof t.gold.idTypes] ?? row.idType}
                        <p className="mt-0.5 font-mono text-[10.5px]">{row.idNumber}</p>
                      </Td>
                      <Td>
                        <span
                          className={
                            row.riskRating === "HIGH"
                              ? "font-semibold text-danger"
                              : row.riskRating === "MEDIUM"
                                ? "font-semibold text-[#9a6a12]"
                                : "font-semibold text-success"
                          }
                        >
                          {t.gold.riskRatings[row.riskRating as keyof typeof t.gold.riskRatings] ??
                            row.riskRating}
                        </span>
                      </Td>
                      <Td className="text-muted">{row.phone}</Td>
                      <Td>
                        <StatusBadge
                          status={goldStatusKey(row.status)}
                          label={k.statuses[row.status as keyof typeof k.statuses] ?? row.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line print-hidden md:hidden">
              {pageRows.map((row) => (
                <li key={row.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/gold/kyc/${row.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {row.legalName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {row.seq ? kycNumber(row.seq) : "—"} · {formatDay(row.createdAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={goldStatusKey(row.status)}
                      label={k.statuses[row.status as keyof typeof k.statuses] ?? row.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {t.gold.idTypes[row.idType as keyof typeof t.gold.idTypes] ?? row.idType} ·{" "}
                    {row.idNumber}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printMode ? (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            basePath="/gold/kyc"
            params={{ status: statusFilter, q: query, page: String(currentPage) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}

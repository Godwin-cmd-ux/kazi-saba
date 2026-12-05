"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, transferNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;
const STATUSES = ["IN_TRANSIT", "RECEIVED"] as const;

export type TransferListRow = {
  id: string;
  seq: number | null;
  transferDate: string;
  fromName: string;
  toName: string;
  fineWeight: number;
  status: string;
  createdAt: string | null;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Rebuilds the transfer register from the local snapshot rows. */
export function buildLocalTransferRows(
  transfers: Record<string, unknown>[],
  locations: Record<string, unknown>[],
): TransferListRow[] {
  const names = new Map(locations.map((row) => [asString(row.id), asString(row.name)]));
  return transfers
    .map((row) => ({
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      transferDate: asString(row.transferDate),
      fromName: names.get(asString(row.fromLocationId)) ?? "—",
      toName: names.get(asString(row.toLocationId)) ?? "—",
      fineWeight: toNumber(row.fineWeight),
      status: asString(row.status) || "IN_TRANSIT",
      createdAt: asString(row.createdAt) || null,
    }))
    .sort((a, b) => {
      const byDate = b.transferDate.localeCompare(a.transferDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function TransfersView({
  t,
  locale,
  canCreate,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  canCreate: boolean;
  initialRows: TransferListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  printMode: boolean;
}) {
  const tr = t.gold.transfers;
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    // An empty snapshot must not blank a register the server already rendered;
    // keep the server rows and look again until the local mirror fills.
    const keepServerRows = initialRows.length > 0 || initialTotal > 0;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const [transfers, locations] = await Promise.all([
          bridge.listRecords({ resource: "GoldTransfer", limit: 5000 }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
        ]);
        if (cancelled) return;
        if (transfers.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalTransferRows(transfers, locations));
        setLocal(true);
      } catch {
        // Keep the server-rendered register when no local profile is open.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows, initialTotal]);

  const filtered = local
    ? statusFilter
      ? rows.filter((row) => row.status === statusFilter)
      : rows
    : rows;
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1150px] space-y-5">
      <ReportPageHeader
        printTitle={tr.title}
        printLabel={t.common.print}
        printFilters={
          statusFilter ? [`${tr.filterStatus}: ${tr.statuses[statusFilter as (typeof STATUSES)[number]]}`] : []
        }
        eyebrow={t.gold.eyebrow}
        title={tr.title}
        description={tr.body}
        backHref="/gold"
        backLabel={t.gold.back}
        actions={
          canCreate ? (
            <Link href="/gold/transfers/new" className={buttonClasses()}>
              {tr.new}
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
        <Select
          name="status"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.currentTarget.value);
            if (local) setPage(1);
          }}
          className="sm:w-56"
          aria-label={tr.filterStatus}
        >
          <option value="">{tr.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {tr.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/transfers" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {tr.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ArrowRightLeft} title={tr.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{tr.number}</Th>
                    <Th>{tr.date}</Th>
                    <Th>{tr.from}</Th>
                    <Th>{tr.to}</Th>
                    <Th align="right">{tr.fineWeight}</Th>
                    <Th>{tr.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/gold/transfers/${row.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {row.seq ? transferNumber(row.seq, new Date(row.transferDate)) : "—"}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(row.transferDate, localeKey)}
                      </Td>
                      <Td>
                        <Link
                          href={`/gold/transfers/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.fromName}
                        </Link>
                      </Td>
                      <Td className="text-muted">{row.toName}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatGrams(row.fineWeight, localeKey)} g
                      </Td>
                      <Td>
                        <StatusBadge
                          status={goldStatusKey(row.status)}
                          label={tr.statuses[row.status as keyof typeof tr.statuses] ?? row.status}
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
                        href={`/gold/transfers/${row.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {row.fromName} → {row.toName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {row.seq ? transferNumber(row.seq, new Date(row.transferDate)) : "—"} ·{" "}
                        {formatDay(row.transferDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={goldStatusKey(row.status)}
                      label={tr.statuses[row.status as keyof typeof tr.statuses] ?? row.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] font-semibold text-navy">
                    {formatGrams(row.fineWeight, localeKey)} g
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printMode ? (
          <div className="print-hidden">
            {local ? (
              totalPages > 1 ? (
                <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3.5">
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    disabled={currentPage <= 1}
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                  >
                    {t.common.previous}
                  </button>
                  <span className="text-[12px] text-muted">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                  >
                    {t.common.next}
                  </button>
                </div>
              ) : null
            ) : (
              <Pagination
                page={initialPage}
                totalPages={totalPages}
                basePath="/gold/transfers"
                params={{ status: statusFilter, page: String(initialPage) }}
                previousLabel={t.common.previous}
                nextLabel={t.common.next}
              />
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}

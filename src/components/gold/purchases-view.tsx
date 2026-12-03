"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Coins } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, purchaseNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;
const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "RECEIVED"] as const;

export type PurchaseListRow = {
  id: string;
  seq: number | null;
  purchaseDate: string;
  sellerName: string;
  grossWeight: number;
  fineWeight: number;
  unitPriceTzs: number;
  netPayable: number;
  status: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Rebuilds the purchase register from the local snapshot rows. */
export function buildLocalPurchaseRows(
  purchases: Record<string, unknown>[],
  kycs: Record<string, unknown>[],
): PurchaseListRow[] {
  const names = new Map(kycs.map((row) => [asString(row.id), asString(row.legalName)]));
  return purchases
    .map((row) => ({
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      purchaseDate: asString(row.purchaseDate),
      sellerName: names.get(asString(row.kycId)) ?? "—",
      grossWeight: toNumber(row.grossWeight),
      fineWeight: toNumber(row.fineWeight),
      unitPriceTzs: toNumber(row.unitPriceTzs),
      netPayable: toNumber(row.netPayable),
      status: asString(row.status) || "SUBMITTED",
    }))
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.id.localeCompare(a.id));
}

export function PurchasesView({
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
  initialRows: PurchaseListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  printMode: boolean;
}) {
  const p = t.gold.purchases;
  const [rows, setRows] = useState(initialRows);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [page, setPage] = useState(initialPage);
  const [local, setLocal] = useState(false);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [purchases, kycs] = await Promise.all([
          bridge.listRecords({ resource: "GoldPurchase", limit: 5000 }),
          bridge.listRecords({ resource: "SellerKyc", limit: 5000 }),
        ]);
        if (cancelled) return;
        setRows(buildLocalPurchaseRows(purchases, kycs));
        setLocal(true);
      } catch {
        // Keep the server-rendered register when no local profile is open.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
      <ReportPrintHeader
        title={p.title}
        filters={statusFilter ? [p.statuses[statusFilter as (typeof STATUSES)[number]]] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.gold.eyebrow}
          title={p.title}
          description={p.body}
          backHref="/gold"
          backLabel={t.gold.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/gold/purchases/new" className={buttonClasses()}>
                  {p.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <form
        method="get"
        className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5 print-hidden"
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
          aria-label={p.filterStatus}
        >
          <option value="">{p.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {p.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/gold/purchases" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {p.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Coins} title={p.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[1040px]">
                <thead>
                  <tr>
                    <Th>{p.number}</Th>
                    <Th>{p.seller}</Th>
                    <Th>{p.date}</Th>
                    <Th align="right">{p.fineWeight}</Th>
                    <Th align="right">{p.unitPrice}</Th>
                    <Th align="right">{p.netPayable}</Th>
                    <Th>{p.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <Tr key={row.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/gold/purchases/${row.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {row.seq ? purchaseNumber(row.seq, new Date(row.purchaseDate)) : "—"}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/gold/purchases/${row.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {row.sellerName}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(row.purchaseDate, localeKey)}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatGrams(row.fineWeight, localeKey)} g
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatTzs(row.unitPriceTzs)}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(row.netPayable)}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={goldStatusKey(row.status)}
                          label={p.statuses[row.status as keyof typeof p.statuses] ?? row.status}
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
                        href={`/gold/purchases/${row.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {row.sellerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {formatDay(row.purchaseDate, localeKey)} · {formatGrams(row.fineWeight, localeKey)} g
                      </p>
                    </div>
                    <StatusBadge
                      status={goldStatusKey(row.status)}
                      label={p.statuses[row.status as keyof typeof p.statuses] ?? row.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">{formatTzs(row.netPayable)}</p>
                </li>
              ))}
            </ul>
          </>
        )}

        {!printMode ? (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            basePath="/gold/purchases"
            params={{ status: statusFilter, page: String(currentPage) }}
            previousLabel={t.common.previous}
            nextLabel={t.common.next}
          />
        ) : null}
      </section>
    </div>
  );
}

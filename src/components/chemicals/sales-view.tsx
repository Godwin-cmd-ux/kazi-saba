"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FlaskConical, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/badge";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { formatQty, saleNumber } from "@/lib/chemicals/format";
import { financeStatusKey } from "@/lib/finance/format";
import { buttonClasses } from "@/components/ui/button";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { desktopBridge } from "@/lib/desktop/bridge";
import { asString, toDateString, type LocalRow } from "./local-rows";

const PAGE_SIZE = 12;

export type SaleListRow = {
  id: string;
  seq: number | null;
  saleDate: string;
  customerName: string;
  createdByName: string | null;
  chemicalCode: string;
  chemicalName: string;
  batchNumber: string;
  baseUnit: string;
  quantity: string;
  unitPriceTzs: string;
  status: string;
  createdAt: string | null;
};

function saleLabel(seq: number | null, date: string): string {
  return seq !== null ? saleNumber(seq, new Date(date)) : "—";
}

function buildLocalRows(
  sales: LocalRow[],
  batches: LocalRow[],
  chemicals: LocalRow[],
  creatorNames: Map<string, string>,
): SaleListRow[] {
  const batchesById = new Map(batches.map((row) => [asString(row.id), row]));
  const chemicalsById = new Map(chemicals.map((row) => [asString(row.id), row]));
  return sales
    .map((row) => {
      const batch = batchesById.get(asString(row.batchId));
      const chemical = batch ? chemicalsById.get(asString(batch.chemicalId)) : undefined;
      return {
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        saleDate: toDateString(row.saleDate) ?? "",
        customerName: asString(row.customerName),
        createdByName: creatorNames.get(asString(row.createdById)) ?? null,
        chemicalCode: asString(chemical?.code),
        chemicalName: asString(chemical?.name),
        batchNumber: asString(batch?.batchNumber),
        baseUnit: asString(chemical?.baseUnit) || "KG",
        quantity: String(row.quantity ?? "0"),
        unitPriceTzs: String(row.unitPriceTzs ?? "0"),
        status: asString(row.status) || "SUBMITTED",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.saleDate.localeCompare(a.saleDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function SalesView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: SaleListRow[];
  initialTotal: number;
  initialPage: number;
  canCreate: boolean;
  printMode: boolean;
}) {
  const [page, setPage] = useState(initialPage);
  const [rows, setRows] = useState(initialRows);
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
        const [sales, batches, chemicals] = await Promise.all([
          bridge.listRecords({ resource: "ChemicalSale", limit: 5000 }),
          bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
          bridge.listRecords({ resource: "Chemical", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (sales.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        const namesById = new Map<string, string>();
        for (const row of sales) {
          const id = asString(row.createdById);
          const match = initialRows.find((entry) => entry.id === asString(row.id));
          if (match?.createdByName) namesById.set(id, match.createdByName);
        }
        setRows(buildLocalRows(sales, batches, chemicals, namesById));
        setLocal(true);
      } catch {
        // The server-rendered table remains visible if the local profile is closed.
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [initialRows, initialTotal]);

  const total = local ? rows.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? rows
      : rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader title={t.chemicals.sales.title} />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.chemicals.eyebrow}
          title={t.chemicals.sales.title}
          description={t.chemicals.sales.body}
          backHref="/chemicals"
          backLabel={t.chemicals.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/chemicals/sales/new" className={buttonClasses()}>
                  <Plus className="h-4 w-4" aria-hidden />
                  {t.chemicals.sales.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <p className="text-[12px] text-muted">
            <span className="font-semibold text-navy">{total}</span> {t.chemicals.sales.title}
          </p>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState icon={FlaskConical} title={t.chemicals.sales.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[980px]">
                <thead>
                  <tr>
                    <Th>{t.chemicals.sales.number}</Th>
                    <Th>{t.chemicals.sales.date}</Th>
                    <Th>{t.chemicals.sales.customer}</Th>
                    <Th>{t.chemicals.sales.batch}</Th>
                    <Th align="right">{t.chemicals.sales.quantity}</Th>
                    <Th align="right">{t.chemicals.sales.unitPrice}</Th>
                    <Th align="right">{t.chemicals.sales.total}</Th>
                    <Th>{t.chemicals.sales.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((sale) => (
                    <Tr key={sale.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/chemicals/sales/${sale.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {saleLabel(sale.seq, sale.saleDate)}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(sale.saleDate, localeKey)}</Td>
                      <Td>
                        <Link
                          href={`/chemicals/sales/${sale.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {sale.customerName}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted">{sale.createdByName ?? "—"}</p>
                      </Td>
                      <Td className="text-muted">
                        <span className="font-semibold text-ink">{sale.chemicalName}</span>
                        <p className="mt-0.5 font-mono text-[10.5px]">{sale.batchNumber}</p>
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatQty(sale.quantity, localeKey)}{" "}
                        {t.chemicals.units[sale.baseUnit as keyof typeof t.chemicals.units] ?? sale.baseUnit}
                      </Td>
                      <Td align="right" className="text-muted">
                        {formatTzs(sale.unitPriceTzs)}
                      </Td>
                      <Td align="right" className="font-semibold text-navy">
                        {formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={financeStatusKey(sale.status)}
                          label={t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((sale) => (
                <li key={sale.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/chemicals/sales/${sale.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {sale.customerName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {saleLabel(sale.seq, sale.saleDate)} · {formatDay(sale.saleDate, localeKey)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-[13px] font-bold tabular-nums text-navy">
                        {formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
                      </span>
                      <StatusBadge
                        status={financeStatusKey(sale.status)}
                        label={t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status}
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">
                    {sale.chemicalCode} · {sale.batchNumber} ·{" "}
                    {formatQty(sale.quantity, localeKey)}{" "}
                    {t.chemicals.units[sale.baseUnit as keyof typeof t.chemicals.units] ?? sale.baseUnit}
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
                basePath="/chemicals/sales"
                params={{ page: String(initialPage) }}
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

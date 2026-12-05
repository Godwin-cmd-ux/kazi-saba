"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { procurementStatusKey, supplierInvoiceNumber } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type InvoiceListRow = {
  id: string;
  seq: number | null;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  amount: number;
  status: string;
  createdAt: string | null;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Rebuilds the supplier-invoice register from the local snapshot rows. */
export function buildLocalInvoiceRows(
  invoices: Record<string, unknown>[],
  suppliers: Record<string, unknown>[],
): InvoiceListRow[] {
  const names = new Map(suppliers.map((row) => [asString(row.id), asString(row.name)]));
  return invoices
    .map((row) => ({
      id: asString(row.id),
      seq: typeof row.seq === "number" ? row.seq : null,
      supplierName: names.get(asString(row.supplierId)) ?? "—",
      invoiceNumber: asString(row.invoiceNumber),
      invoiceDate: toDateString(row.invoiceDate) ?? "",
      amount: toNumber(row.amount),
      status: asString(row.status) || "SUBMITTED",
      createdAt: toDateString(row.createdAt),
    }))
    .sort((a, b) => {
      const byDate = b.invoiceDate.localeCompare(a.invoiceDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function InvoicesView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  canCreate,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: InvoiceListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const n = t.procurement.invoices;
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
        const [invoices, suppliers] = await Promise.all([
          bridge.listRecords({ resource: "SupplierInvoice", limit: 5000 }),
          bridge.listRecords({ resource: "Supplier", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (invoices.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalInvoiceRows(invoices, suppliers));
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

  const filtered = local && statusFilter ? rows.filter((row) => row.status === statusFilter) : rows;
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
      <ReportPrintHeader
        title={n.title}
        filters={statusFilter ? [n.statuses[statusFilter as keyof typeof n.statuses] ?? statusFilter] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={n.title}
          description={n.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/procurement/invoices/new" className={buttonClasses()}>
                  {n.new}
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
          defaultValue={statusFilter}
          className="sm:w-56"
          aria-label={n.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{n.allStatuses}</option>
          {(["SUBMITTED", "APPROVED", "REJECTED", "PAID"] as const).map((status) => (
            <option key={status} value={status}>
              {n.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/invoices" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {n.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Receipt} title={n.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{n.invoiceNumber}</Th>
                    <Th>{n.supplier}</Th>
                    <Th>{n.invoiceDate}</Th>
                    <Th align="right">{n.amount}</Th>
                    <Th>{n.number}</Th>
                    <Th>{n.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((invoice) => (
                    <Tr key={invoice.id}>
                      <Td>
                        <Link
                          href={`/procurement/invoices/${invoice.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {invoice.invoiceNumber}
                        </Link>
                      </Td>
                      <Td className="text-muted">{invoice.supplierName}</Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(invoice.invoiceDate, localeKey)}
                      </Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(invoice.amount)}
                      </Td>
                      <Td className="font-mono text-[10.5px] text-muted">
                        {invoice.seq !== null ? supplierInvoiceNumber(invoice.seq) : "—"}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(invoice.status)}
                          label={n.statuses[invoice.status as keyof typeof n.statuses] ?? invoice.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((invoice) => (
                <li key={invoice.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/invoices/${invoice.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {invoice.supplierName} · {formatDay(invoice.invoiceDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(invoice.status)}
                      label={n.statuses[invoice.status as keyof typeof n.statuses] ?? invoice.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] font-semibold text-navy">
                    {formatTzs(invoice.amount)}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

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
              basePath="/procurement/invoices"
              params={{ status: initialStatus, page: String(initialPage) }}
              previousLabel={t.common.previous}
              nextLabel={t.common.next}
            />
          )}
        </div>
      </section>
    </div>
  );
}

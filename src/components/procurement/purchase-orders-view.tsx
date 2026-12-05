"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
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
import { procurementStatusKey, purchaseOrderNumber } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type PurchaseOrderListRow = {
  id: string;
  seq: number | null;
  supplierName: string;
  orderDate: string;
  total: number;
  receiptCount: number;
  invoiceCount: number;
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

/** Rebuilds the purchase-order register from the local snapshot rows. */
export function buildLocalPurchaseOrderRows(
  orders: Record<string, unknown>[],
  suppliers: Record<string, unknown>[],
  receipts: Record<string, unknown>[],
  invoices: Record<string, unknown>[],
): PurchaseOrderListRow[] {
  const names = new Map(suppliers.map((row) => [asString(row.id), asString(row.name)]));
  const receiptCounts = new Map<string, number>();
  for (const receipt of receipts) {
    const poId = asString(receipt.poId);
    if (poId) receiptCounts.set(poId, (receiptCounts.get(poId) ?? 0) + 1);
  }
  const invoiceCounts = new Map<string, number>();
  for (const invoice of invoices) {
    const poId = asString(invoice.poId);
    if (poId) invoiceCounts.set(poId, (invoiceCounts.get(poId) ?? 0) + 1);
  }
  return orders
    .map((row) => {
      const id = asString(row.id);
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        supplierName: names.get(asString(row.supplierId)) ?? "—",
        orderDate: toDateString(row.orderDate) ?? "",
        total: toNumber(row.total),
        receiptCount: receiptCounts.get(id) ?? 0,
        invoiceCount: invoiceCounts.get(id) ?? 0,
        status: asString(row.status) || "SUBMITTED",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.orderDate.localeCompare(a.orderDate);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function filterPurchaseOrderRows(
  rows: PurchaseOrderListRow[],
  status: string,
): PurchaseOrderListRow[] {
  return status ? rows.filter((row) => row.status === status) : rows;
}

export function PurchaseOrdersView({
  t,
  locale,
  initialRows,
  initialTotal,
  initialPage,
  initialStatus,
  printMode,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRows: PurchaseOrderListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  printMode: boolean;
}) {
  const p = t.procurement.purchaseOrders;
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
        const [orders, suppliers, receipts, invoices] = await Promise.all([
          bridge.listRecords({ resource: "PurchaseOrder", limit: 5000 }),
          bridge.listRecords({ resource: "Supplier", limit: 5000 }),
          bridge.listRecords({ resource: "GoodsReceipt", limit: 20000 }),
          bridge.listRecords({ resource: "SupplierInvoice", limit: 20000 }),
        ]);
        if (cancelled) return;
        if (orders.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalPurchaseOrderRows(orders, suppliers, receipts, invoices));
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

  const filtered = local ? filterPurchaseOrderRows(rows, statusFilter) : rows;
  const total = local ? filtered.length : initialTotal;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = local ? Math.min(page, totalPages) : initialPage;
  const pageRows = local
    ? printMode
      ? filtered
      : filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : rows;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPrintHeader
        title={p.title}
        filters={statusFilter ? [p.statuses[statusFilter as keyof typeof p.statuses] ?? statusFilter] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={p.title}
          description={p.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={<PrintReportButton label={t.common.print} />}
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
          aria-label={p.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{p.allStatuses}</option>
          {(["SUBMITTED", "APPROVED", "REJECTED"] as const).map((status) => (
            <option key={status} value={status}>
              {p.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/purchase-orders" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {p.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={ShoppingCart} title={p.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[940px]">
                <thead>
                  <tr>
                    <Th>{p.number}</Th>
                    <Th>{p.supplier}</Th>
                    <Th>{p.orderDate}</Th>
                    <Th align="right">{p.total}</Th>
                    <Th align="right">{p.receipts}</Th>
                    <Th align="right">{p.invoices}</Th>
                    <Th>{p.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((order) => (
                    <Tr key={order.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/purchase-orders/${order.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {order.seq !== null ? purchaseOrderNumber(order.seq, new Date(order.orderDate)) : "—"}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/purchase-orders/${order.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {order.supplierName}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">{formatDay(order.orderDate, localeKey)}</Td>
                      <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                        {formatTzs(order.total)}
                      </Td>
                      <Td align="right" className="text-muted">
                        {order.receiptCount}
                      </Td>
                      <Td align="right" className="text-muted">
                        {order.invoiceCount}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(order.status)}
                          label={p.statuses[order.status as keyof typeof p.statuses] ?? order.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((order) => (
                <li key={order.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/purchase-orders/${order.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {order.supplierName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {order.seq !== null ? purchaseOrderNumber(order.seq, new Date(order.orderDate)) : "—"} ·{" "}
                        {formatDay(order.orderDate, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(order.status)}
                      label={p.statuses[order.status as keyof typeof p.statuses] ?? order.status}
                    />
                  </div>
                  <p className="mt-2 text-[11.5px] text-muted">{formatTzs(order.total)}</p>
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
              basePath="/procurement/purchase-orders"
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

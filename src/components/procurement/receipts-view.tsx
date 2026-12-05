"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState } from "@/components/ui/empty-state";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay } from "@/lib/hr/format";
import { goodsReceiptNumber, procurementStatusKey, purchaseOrderNumber } from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

const PAGE_SIZE = 12;

export type ReceiptListRow = {
  id: string;
  seq: number | null;
  supplierName: string;
  poLabel: string;
  receivedAt: string;
  deliveryNoteRef: string | null;
  lineCount: number;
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

/** Rebuilds the goods-receipt register from the local snapshot rows. */
export function buildLocalReceiptRows(
  receipts: Record<string, unknown>[],
  receiptLines: Record<string, unknown>[],
  orders: Record<string, unknown>[],
  suppliers: Record<string, unknown>[],
): ReceiptListRow[] {
  const supplierNames = new Map(suppliers.map((row) => [asString(row.id), asString(row.name)]));
  const orderRows = new Map(orders.map((row) => [asString(row.id), row]));
  const counts = new Map<string, number>();
  for (const line of receiptLines) {
    const receiptId = asString(line.receiptId);
    if (receiptId) counts.set(receiptId, (counts.get(receiptId) ?? 0) + 1);
  }
  return receipts
    .map((row) => {
      const id = asString(row.id);
      const order = orderRows.get(asString(row.poId));
      const supplierName = order ? supplierNames.get(asString(order.supplierId)) ?? "—" : "—";
      const orderDate = order ? toDateString(order.orderDate) : null;
      return {
        id,
        seq: typeof row.seq === "number" ? row.seq : null,
        supplierName,
        poLabel:
          order && typeof order.seq === "number" && orderDate
            ? purchaseOrderNumber(order.seq, new Date(orderDate))
            : "—",
        receivedAt: toDateString(row.receivedAt) ?? "",
        deliveryNoteRef: asString(row.deliveryNoteRef) || null,
        lineCount: counts.get(id) ?? 0,
        status: asString(row.status) || "PENDING",
        createdAt: toDateString(row.createdAt),
      };
    })
    .sort((a, b) => {
      const byDate = b.receivedAt.localeCompare(a.receivedAt);
      if (byDate !== 0) return byDate;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
}

export function ReceiptsView({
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
  initialRows: ReceiptListRow[];
  initialTotal: number;
  initialPage: number;
  initialStatus: string;
  canCreate: boolean;
  printMode: boolean;
}) {
  const r = t.procurement.receipts;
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
        const [receipts, lines, orders, suppliers] = await Promise.all([
          bridge.listRecords({ resource: "GoodsReceipt", limit: 5000 }),
          bridge.listRecords({ resource: "GoodsReceiptLine", limit: 20000 }),
          bridge.listRecords({ resource: "PurchaseOrder", limit: 5000 }),
          bridge.listRecords({ resource: "Supplier", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (receipts.length === 0 && keepServerRows) {
          attempts += 1;
          if (attempts < 100) timer = setTimeout(() => void load(), 3000);
          return;
        }
        setRows(buildLocalReceiptRows(receipts, lines, orders, suppliers));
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

  const filtered = useMemo(
    () => (local && statusFilter ? rows.filter((row) => row.status === statusFilter) : rows),
    [rows, statusFilter, local],
  );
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
        title={r.title}
        filters={statusFilter ? [`${r.filterStatus}: ${r.statuses[statusFilter as keyof typeof r.statuses] ?? statusFilter}`] : []}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={r.title}
          description={r.body}
          backHref="/procurement"
          backLabel={t.procurement.back}
          actions={
            <>
              <PrintReportButton label={t.common.print} />
              {canCreate ? (
                <Link href="/procurement/receipts/new" className={buttonClasses()}>
                  {r.new}
                </Link>
              ) : null}
            </>
          }
        />
      </div>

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
          defaultValue={statusFilter}
          className="sm:w-56"
          aria-label={r.filterStatus}
          onChange={(event) => {
            if (!local) return;
            setStatusFilter(event.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">{r.allStatuses}</option>
          {(["PENDING", "POSTED"] as const).map((status) => (
            <option key={status} value={status}>
              {r.statuses[status]}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <button type="submit" className={buttonClasses({ variant: "navy" })}>
            {t.common.apply}
          </button>
          <Link href="/procurement/receipts" className={buttonClasses({ variant: "secondary" })}>
            {t.common.clear}
          </Link>
        </div>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{total}</span> {r.title}
        </p>
      </form>

      <section className="card overflow-hidden">
        {pageRows.length === 0 ? (
          <EmptyState icon={Truck} title={r.noResults} />
        ) : (
          <>
            <div className="hidden md:block print:block">
              <Table minWidth="min-w-[860px]">
                <thead>
                  <tr>
                    <Th>{r.number}</Th>
                    <Th>{r.supplier}</Th>
                    <Th>{r.receivedAt}</Th>
                    <Th>{r.deliveryNote}</Th>
                    <Th align="right">{r.lines}</Th>
                    <Th>{r.status}</Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((receipt) => (
                    <Tr key={receipt.id}>
                      <Td className="whitespace-nowrap font-mono text-[11px] text-muted">
                        <Link
                          href={`/procurement/receipts/${receipt.id}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {receipt.seq !== null
                            ? goodsReceiptNumber(receipt.seq, new Date(receipt.receivedAt))
                            : "—"}
                        </Link>
                      </Td>
                      <Td>
                        <Link
                          href={`/procurement/receipts/${receipt.id}`}
                          className="font-semibold text-navy hover:text-orange-700 hover:underline"
                        >
                          {receipt.supplierName}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">{receipt.poLabel}</p>
                      </Td>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDay(receipt.receivedAt, localeKey)}
                      </Td>
                      <Td className="text-muted">{receipt.deliveryNoteRef ?? "—"}</Td>
                      <Td align="right" className="font-semibold text-navy">
                        {receipt.lineCount}
                      </Td>
                      <Td>
                        <StatusBadge
                          status={procurementStatusKey(receipt.status)}
                          label={r.statuses[receipt.status as keyof typeof r.statuses] ?? receipt.status}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden print:hidden">
              {pageRows.map((receipt) => (
                <li key={receipt.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/receipts/${receipt.id}`}
                        className="truncate text-[13.5px] font-semibold text-navy"
                      >
                        {receipt.supplierName}
                      </Link>
                      <p className="mt-0.5 font-mono text-[11px] text-muted">
                        {receipt.seq !== null
                          ? goodsReceiptNumber(receipt.seq, new Date(receipt.receivedAt))
                          : "—"}{" "}
                        · {formatDay(receipt.receivedAt, localeKey)}
                      </p>
                    </div>
                    <StatusBadge
                      status={procurementStatusKey(receipt.status)}
                      label={r.statuses[receipt.status as keyof typeof r.statuses] ?? receipt.status}
                    />
                  </div>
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
                basePath="/procurement/receipts"
                params={{ status: initialStatus, page: String(initialPage) }}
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

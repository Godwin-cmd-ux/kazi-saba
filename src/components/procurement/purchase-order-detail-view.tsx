"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardCheck, Receipt, ShoppingCart, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  goodsReceiptNumber,
  procurementStatusKey,
  purchaseOrderNumber,
  supplierInvoiceNumber,
} from "@/lib/procurement/format";
import { clearanceStatusKey } from "@/lib/finance/clearance";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PurchaseOrderDetailLine = {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
  sortOrder: number;
};

export type PurchaseOrderDetailData = {
  id: string;
  seq: number | null;
  supplierName: string;
  requisitionId: string;
  requisitionPurpose: string;
  createdByName: string | null;
  approvedByName: string | null;
  orderDate: string;
  expectedDate: string | null;
  status: string;
  notes: string | null;
  approvedAt: string | null;
  rejectionNote: string | null;
  total: string;
  lines: PurchaseOrderDetailLine[];
  receipts: { id: string; seq: number | null; receivedAt: string; status: string }[];
  invoices: {
    id: string;
    seq: number | null;
    invoiceNumber: string;
    invoiceDate: string;
    amount: string;
    status: string;
  }[];
};

export type PurchaseOrderClearanceData = {
  id: string;
  seq: number;
  status: "PENDING" | "CLEARED" | "REJECTED";
  requestedAt: string;
  requestedByName: string;
  decidedAt: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  events: { id: string; action: string; note: string | null; createdAt: string; actorName: string }[];
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullable(value: unknown): string | null {
  const text = asString(value);
  return text.length > 0 ? text : null;
}

function toDateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function PurchaseOrderDetailView({
  t,
  locale,
  initialOrder,
  initialClearance,
  savedMessage,
  canOpenClearance,
  canCreateReceipt,
  canCreateInvoice,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialOrder: PurchaseOrderDetailData | null;
  initialClearance: PurchaseOrderClearanceData | null;
  savedMessage: string | null;
  canOpenClearance: boolean;
  canCreateReceipt: boolean;
  canCreateInvoice: boolean;
}) {
  const p = t.procurement.purchaseOrders;
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [order, setOrder] = useState(initialOrder);
  const [localClearance, setLocalClearance] = useState<PurchaseOrderClearanceData | null>(null);
  const [local, setLocal] = useState(false);
  const orderId = initialOrder?.id ?? null;

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge || !orderId) return;
    try {
      const row = await bridge.getRecord({ resource: "PurchaseOrder", id: orderId });
      if (!row) return;
      const supplierId = asString(row.supplierId);
      const requisitionId = asString(row.requisitionId);
      const [supplier, requisition, lines, receipts, invoices, clearances] = await Promise.all([
        bridge.getRecord({ resource: "Supplier", id: supplierId }),
        bridge.getRecord({ resource: "Requisition", id: requisitionId }),
        bridge.listRecords({ resource: "PurchaseOrderLine", limit: 500, where: { poId: orderId } }),
        bridge.listRecords({ resource: "GoodsReceipt", limit: 500, where: { poId: orderId } }),
        bridge.listRecords({ resource: "SupplierInvoice", limit: 500, where: { poId: orderId } }),
        bridge.listRecords({
          resource: "FinanceClearance",
          limit: 5,
          where: { sourceType: "purchase_order", sourceId: orderId },
        }),
      ]);

      const clearanceRow = clearances[0];
      const events = clearanceRow
        ? await bridge.listRecords({
            resource: "FinanceClearanceEvent",
            limit: 100,
            where: { clearanceId: asString(clearanceRow.id) },
          })
        : [];

      setOrder({
        id: orderId,
        seq: typeof row.seq === "number" ? row.seq : null,
        supplierName: asString(supplier?.name) || "—",
        requisitionId,
        requisitionPurpose: asString(requisition?.purpose) || "—",
        createdByName: null,
        approvedByName: null,
        orderDate: toDateString(row.orderDate) ?? "",
        expectedDate: toDateString(row.expectedDate),
        status: asString(row.status) || "SUBMITTED",
        notes: nullable(row.notes),
        approvedAt: toDateString(row.approvedAt),
        rejectionNote: nullable(row.rejectionNote),
        total: String(row.total ?? "0"),
        lines: lines
          .map((line) => ({
            id: asString(line.id),
            description: asString(line.description),
            quantity: String(line.quantity ?? "0"),
            unitPrice: String(line.unitPrice ?? "0"),
            lineTotal: String(line.lineTotal ?? "0"),
            sortOrder: typeof line.sortOrder === "number" ? line.sortOrder : 0,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
        receipts: receipts
          .map((receipt) => ({
            id: asString(receipt.id),
            seq: typeof receipt.seq === "number" ? receipt.seq : null,
            receivedAt: toDateString(receipt.receivedAt) ?? "",
            status: asString(receipt.status) || "PENDING",
          }))
          .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
        invoices: invoices
          .map((invoice) => ({
            id: asString(invoice.id),
            seq: typeof invoice.seq === "number" ? invoice.seq : null,
            invoiceNumber: asString(invoice.invoiceNumber),
            invoiceDate: toDateString(invoice.invoiceDate) ?? "",
            amount: String(invoice.amount ?? "0"),
            status: asString(invoice.status) || "SUBMITTED",
          }))
          .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.id.localeCompare(a.id)),
      });

      setLocalClearance(
        clearanceRow
          ? {
              id: asString(clearanceRow.id),
              seq: typeof clearanceRow.seq === "number" ? clearanceRow.seq : 0,
              status:
                (asString(clearanceRow.status) as PurchaseOrderClearanceData["status"]) || "PENDING",
              requestedAt: toDateString(clearanceRow.requestedAt) ?? "",
              requestedByName: "—",
              decidedAt: toDateString(clearanceRow.decidedAt),
              decidedByName: null,
              decisionNote: nullable(clearanceRow.decisionNote),
              events: events.map((event) => ({
                id: asString(event.id),
                action: asString(event.action) || "REQUESTED",
                note: nullable(event.note),
                createdAt: toDateString(event.createdAt) ?? "",
                actorName: "—",
              })),
            }
          : null,
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [orderId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!order) {
    return (
      <div className="mx-auto max-w-[900px]">
        <section className="card p-6">
          <FormAlert tone="error">{t.procurement.validation.notFound}</FormAlert>
        </section>
      </div>
    );
  }

  const practicalClearance = local ? localClearance : initialClearance;
  const approved = order.status === "APPROVED" && practicalClearance?.status === "CLEARED";
  const label =
    order.seq !== null ? purchaseOrderNumber(order.seq, new Date(order.orderDate)) : "—";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={label}
        filters={[order.supplierName, p.statuses[order.status as keyof typeof p.statuses] ?? order.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={order.supplierName}
          description={`${label} · ${formatDay(order.orderDate, localeKey)}`}
          backHref="/procurement/purchase-orders"
          backLabel={p.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{p.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{label}</p>
              </div>
              <StatusBadge
                status={procurementStatusKey(order.status)}
                label={p.statuses[order.status as keyof typeof p.statuses] ?? order.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={p.requisition}
                value={
                  <Link
                    href={`/procurement/requisitions/${order.requisitionId}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {order.requisitionPurpose}
                  </Link>
                }
              />
              <Detail label={p.createdBy} value={order.createdByName} />
              <Detail
                label={p.expectedDate}
                value={order.expectedDate ? formatDay(order.expectedDate, localeKey) : null}
              />
              <Detail label={p.notes} value={order.notes} />
              <Detail label={p.approvedBy} value={order.approvedByName} />
              <Detail
                label={p.approvedOn}
                value={order.approvedAt ? formatDayTime(order.approvedAt, localeKey) : null}
              />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{p.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{t.procurement.requisitions.lineDescription}</Th>
                  <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                  <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                  <Th align="right">{t.procurement.requisitions.lineTotal}</Th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.quantity)}
                    </Td>
                    <Td align="right" className="whitespace-nowrap text-muted">
                      {formatTzs(line.unitPrice)}
                    </Td>
                    <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                      {formatTzs(line.lineTotal)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 sm:px-6">
              <span className="text-[12px] font-medium text-muted">{p.total}</span>
              <span className="text-[14px] font-semibold text-navy">{formatTzs(order.total)}</span>
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.receipts}</h2>
              </div>
            </div>
            {order.receipts.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-muted">{t.procurement.receipts.noResults}</p>
            ) : (
              <ul className="divide-y divide-line">
                {order.receipts.map((receipt) => (
                  <li key={receipt.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <Link
                      href={`/procurement/receipts/${receipt.id}`}
                      className="font-mono text-[11.5px] text-navy hover:text-orange-700 hover:underline"
                    >
                      {receipt.seq !== null
                        ? goodsReceiptNumber(receipt.seq, new Date(receipt.receivedAt))
                        : "—"}
                    </Link>
                    <div className="flex items-center gap-3">
                      <span className="text-[11.5px] text-muted">
                        {formatDay(receipt.receivedAt, localeKey)}
                      </span>
                      <StatusBadge
                        status={procurementStatusKey(receipt.status)}
                        label={
                          t.procurement.receipts.statuses[
                            receipt.status as keyof typeof t.procurement.receipts.statuses
                          ] ?? receipt.status
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.invoices}</h2>
              </div>
            </div>
            {order.invoices.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-muted">{t.procurement.invoices.noResults}</p>
            ) : (
              <ul className="divide-y divide-line">
                {order.invoices.map((invoice) => (
                  <li key={invoice.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
                    <div className="min-w-0">
                      <Link
                        href={`/procurement/invoices/${invoice.id}`}
                        className="font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                        {invoice.seq !== null ? supplierInvoiceNumber(invoice.seq) : "—"}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="whitespace-nowrap text-[12px] font-semibold text-navy">
                        {formatTzs(invoice.amount)}
                      </span>
                      <StatusBadge
                        status={procurementStatusKey(invoice.status)}
                        label={
                          t.procurement.invoices.statuses[
                            invoice.status as keyof typeof t.procurement.invoices.statuses
                          ] ?? invoice.status
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          {local ? (
            practicalClearance ? (
              <section className="card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-navy" aria-hidden />
                    <h2 className="section-title">{x.title}</h2>
                  </div>
                  <StatusBadge
                    status={clearanceStatusKey(practicalClearance.status)}
                    label={x.statuses[practicalClearance.status]}
                  />
                </div>
                <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                  <Detail
                    label={x.number}
                    value={
                      practicalClearance.seq > 0
                        ? `FC-${String(practicalClearance.seq).padStart(5, "0")}`
                        : null
                    }
                  />
                  <Detail label={x.requestedBy} value={practicalClearance.requestedByName} />
                  <Detail
                    label={x.requestedAt}
                    value={
                      practicalClearance.requestedAt
                        ? formatDayTime(practicalClearance.requestedAt, localeKey)
                        : null
                    }
                  />
                  {practicalClearance.decidedAt ? (
                    <Detail
                      label={x.decidedBy}
                      value={formatDayTime(practicalClearance.decidedAt, localeKey)}
                    />
                  ) : null}
                  {practicalClearance.decisionNote ? (
                    <Detail label={x.decisionNote} value={practicalClearance.decisionNote} />
                  ) : null}
                </dl>
                {canOpenClearance ? (
                  <div className="border-t border-line px-5 py-3.5 sm:px-6">
                    <Link
                      href={`/finance/clearance/${practicalClearance.id}`}
                      className="text-[12.5px] font-semibold text-navy hover:underline"
                    >
                      {t.common.open}
                    </Link>
                  </div>
                ) : null}
              </section>
            ) : (
              <section className="card p-5">
                <FormAlert tone="error">{t.procurement.validation.notAllowed}</FormAlert>
              </section>
            )
          ) : initialClearance ? (
            <ClearanceStatusCard
              t={t}
              locale={locale}
              canOpen={canOpenClearance}
              clearance={{
                id: initialClearance.id,
                seq: initialClearance.seq,
                status: initialClearance.status,
                requestedAt: new Date(initialClearance.requestedAt),
                requestedBy: { fullName: initialClearance.requestedByName },
                decidedAt: initialClearance.decidedAt ? new Date(initialClearance.decidedAt) : null,
                decidedBy: initialClearance.decidedByName
                  ? { fullName: initialClearance.decidedByName }
                  : null,
                decisionNote: initialClearance.decisionNote,
                events: initialClearance.events.map((event) => ({
                  id: event.id,
                  action: event.action,
                  note: event.note,
                  createdAt: new Date(event.createdAt),
                  actor: { fullName: event.actorName },
                })),
              }}
            />
          ) : (
            <section className="card p-5">
              <FormAlert tone="error">{t.procurement.validation.notAllowed}</FormAlert>
            </section>
          )}

          <section className="card print-hidden">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.receipts}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                {approved ? p.approveBody : p.awaitingApprovalNote}
              </p>
            </div>
            {approved ? (
              <div className="space-y-2 p-5">
                {canCreateReceipt ? (
                  <Link
                    href={`/procurement/receipts/new?po=${order.id}`}
                    className={buttonClasses({ variant: "navy", className: "w-full" })}
                  >
                    {p.createReceipt}
                  </Link>
                ) : null}
                {canCreateInvoice ? (
                  <Link
                    href={`/procurement/invoices/new?po=${order.id}`}
                    className={buttonClasses({ variant: "secondary", className: "w-full" })}
                  >
                    {p.createInvoice}
                  </Link>
                ) : null}
              </div>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}

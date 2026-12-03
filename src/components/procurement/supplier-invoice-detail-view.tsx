"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardCheck, Receipt, Scale, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { SupplierInvoicePayForm } from "@/components/procurement/supplier-invoice-pay-form";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  supplierInvoiceNumber,
} from "@/lib/procurement/format";
import { clearanceStatusKey } from "@/lib/finance/clearance";
import { desktopBridge } from "@/lib/desktop/bridge";

export type SupplierInvoiceDetailData = {
  id: string;
  seq: number | null;
  poId: string;
  poLabel: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  amount: string;
  notes: string | null;
  status: string;
  submittedByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionNote: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  paidByName: string | null;
  paidAt: string | null;
};

export type InvoiceMatchData = {
  poTotal: number;
  receivedValue: number;
  invoicedSoFar: number;
  available: number;
  hasPostedReceipt: boolean;
};

export type InvoiceClearanceData = {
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

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function SupplierInvoiceDetailView({
  t,
  locale,
  initialInvoice,
  initialMatch,
  initialClearance,
  savedMessage,
  canPay,
  canOpenClearance,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialInvoice: SupplierInvoiceDetailData | null;
  initialMatch: InvoiceMatchData | null;
  initialClearance: InvoiceClearanceData | null;
  savedMessage: string | null;
  canPay: boolean;
  canOpenClearance: boolean;
}) {
  const n = t.procurement.invoices;
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [invoice, setInvoice] = useState(initialInvoice);
  const [match, setMatch] = useState(initialMatch);
  const [localClearance, setLocalClearance] = useState<InvoiceClearanceData | null>(null);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const invoiceId = initialInvoice?.id ?? null;

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge || !invoiceId) return;
    try {
      const row = await bridge.getRecord({ resource: "SupplierInvoice", id: invoiceId });
      if (!row) return;
      const poId = asString(row.poId);
      const [order, supplier, clearances, poLines, receipts, postedLines, invoices] =
        await Promise.all([
          bridge.getRecord({ resource: "PurchaseOrder", id: poId }),
          bridge.getRecord({ resource: "Supplier", id: asString(row.supplierId) }),
          bridge.listRecords({
            resource: "FinanceClearance",
            limit: 5,
            where: { sourceType: "supplier_invoice", sourceId: invoiceId },
          }),
          bridge.listRecords({ resource: "PurchaseOrderLine", limit: 500, where: { poId } }),
          bridge.listRecords({ resource: "GoodsReceipt", limit: 500, where: { poId } }),
          bridge.listRecords({ resource: "GoodsReceiptLine", limit: 5000 }),
          bridge.listRecords({ resource: "SupplierInvoice", limit: 500, where: { poId } }),
        ]);

      const postedReceiptIds = new Set(
        receipts.filter((receipt) => receipt.status === "POSTED").map((receipt) => asString(receipt.id)),
      );
      const prices = new Map(poLines.map((line) => [asString(line.id), toNumber(line.unitPrice)]));
      const posted = postedLines.filter((line) =>
        postedReceiptIds.has(asString(line.receiptId)),
      );
      const receivedValue = round2(
        posted.reduce(
          (sum, line) => sum + toNumber(line.quantity) * (prices.get(asString(line.poLineId)) ?? 0),
          0,
        ),
      );
      const invoicedSoFar = round2(
        invoices
          .filter((entry) => asString(entry.status) !== "REJECTED")
          .reduce((sum, entry) => sum + toNumber(entry.amount), 0),
      );
      setMatch({
        poTotal: toNumber(order?.total),
        receivedValue,
        invoicedSoFar,
        available: round2(receivedValue - invoicedSoFar),
        hasPostedReceipt: posted.length > 0,
      });

      const orderDate = order ? toDateString(order.orderDate) : null;
      setInvoice({
        id: invoiceId,
        seq: typeof row.seq === "number" ? row.seq : null,
        poId,
        poLabel:
          order && typeof order.seq === "number" && orderDate
            ? purchaseOrderNumber(order.seq, new Date(orderDate))
            : "—",
        supplierName: asString(supplier?.name) || "—",
        invoiceNumber: asString(row.invoiceNumber),
        invoiceDate: toDateString(row.invoiceDate) ?? "",
        amount: String(row.amount ?? "0"),
        notes: nullable(row.notes),
        status: asString(row.status) || "SUBMITTED",
        submittedByName: null,
        approvedByName: null,
        approvedAt: toDateString(row.approvedAt),
        rejectionNote: nullable(row.rejectionNote),
        paymentMethod: nullable(row.paymentMethod),
        paymentReference: nullable(row.paymentReference),
        paidByName: null,
        paidAt: toDateString(row.paidAt),
      });

      const clearanceRow = clearances[0];
      const events = clearanceRow
        ? await bridge.listRecords({
            resource: "FinanceClearanceEvent",
            limit: 100,
            where: { clearanceId: asString(clearanceRow.id) },
          })
        : [];
      setLocalClearance(
        clearanceRow
          ? {
              id: asString(clearanceRow.id),
              seq: typeof clearanceRow.seq === "number" ? clearanceRow.seq : 0,
              status:
                (asString(clearanceRow.status) as InvoiceClearanceData["status"]) || "PENDING",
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
  }, [invoiceId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!invoice) {
    return (
      <div className="mx-auto max-w-[900px]">
        <section className="card p-6">
          <FormAlert tone="error">{t.procurement.validation.notFound}</FormAlert>
        </section>
      </div>
    );
  }

  const clearance = local ? localClearance : initialClearance;
  const canPayNow = invoice.status === "APPROVED" && clearance?.status === "CLEARED" && canPay;
  const label = invoice.seq !== null ? supplierInvoiceNumber(invoice.seq) : "—";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={label}
        filters={[invoice.invoiceNumber, invoice.supplierName, n.statuses[invoice.status as keyof typeof n.statuses] ?? invoice.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={invoice.invoiceNumber}
          description={`${label} · ${invoice.supplierName}`}
          backHref="/procurement/invoices"
          backLabel={n.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{n.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{label}</p>
              </div>
              <StatusBadge
                status={procurementStatusKey(invoice.status)}
                label={n.statuses[invoice.status as keyof typeof n.statuses] ?? invoice.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={n.po}
                value={
                  <Link
                    href={`/procurement/purchase-orders/${invoice.poId}`}
                    className="font-mono text-[12px] text-navy hover:text-orange-700 hover:underline"
                  >
                    {invoice.poLabel}
                  </Link>
                }
              />
              <Detail label={n.supplier} value={invoice.supplierName} />
              <Detail label={n.invoiceNumber} value={invoice.invoiceNumber} />
              <Detail label={n.invoiceDate} value={formatDay(invoice.invoiceDate, localeKey)} />
              <Detail label={n.amount} value={formatTzs(invoice.amount)} />
              <Detail label={n.submittedBy} value={invoice.submittedByName} />
              <Detail label={n.notes} value={invoice.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{n.matchTitle}</h2>
              </div>
              <p className="mt-1 text-[12.5px] leading-5 text-muted">{n.matchBody}</p>
            </div>
            <div className="space-y-3 p-5 sm:p-6">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Detail label={n.poTotal} value={formatTzs(match?.poTotal ?? 0)} />
                <Detail label={n.receivedValue} value={formatTzs(match?.receivedValue ?? 0)} />
                <Detail label={n.invoicedSoFar} value={formatTzs(match?.invoicedSoFar ?? 0)} />
                <Detail label={n.availableToInvoice} value={formatTzs(match?.available ?? 0)} />
              </dl>
              {match?.hasPostedReceipt ? (
                <Badge tone={(match.available ?? 0) >= -0.005 ? "success" : "danger"} dot>
                  {n.matchOk}
                </Badge>
              ) : (
                <FormAlert tone="error">{n.receiptsNeeded}</FormAlert>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{n.payTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{n.payBody}</p>
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={n.approvedBy} value={invoice.approvedByName} />
              <Detail
                label={n.approvedOn}
                value={invoice.approvedAt ? formatDayTime(invoice.approvedAt, localeKey) : null}
              />
              <Detail
                label={n.paymentMethod}
                value={
                  invoice.paymentMethod
                    ? n.paymentMethods[invoice.paymentMethod as keyof typeof n.paymentMethods] ??
                      invoice.paymentMethod
                    : null
                }
              />
              <Detail label={n.paymentReference} value={invoice.paymentReference} />
              <Detail label={n.paidBy} value={invoice.paidByName} />
              <Detail
                label={n.paidAt}
                value={invoice.paidAt ? formatDayTime(invoice.paidAt, localeKey) : null}
              />
              <Detail label={n.rejectionNote} value={invoice.rejectionNote} />
            </dl>
          </section>
        </div>

        <aside className="space-y-5">
          {local ? (
            clearance ? (
              <section className="card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-navy" aria-hidden />
                    <h2 className="section-title">{x.title}</h2>
                  </div>
                  <StatusBadge
                    status={clearanceStatusKey(clearance.status)}
                    label={x.statuses[clearance.status]}
                  />
                </div>
                <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                  <Detail
                    label={x.number}
                    value={clearance.seq > 0 ? `FC-${String(clearance.seq).padStart(5, "0")}` : null}
                  />
                  <Detail label={x.requestedBy} value={clearance.requestedByName} />
                  <Detail
                    label={x.requestedAt}
                    value={clearance.requestedAt ? formatDayTime(clearance.requestedAt, localeKey) : null}
                  />
                  {clearance.decidedAt ? (
                    <Detail label={x.decidedBy} value={formatDayTime(clearance.decidedAt, localeKey)} />
                  ) : null}
                  {clearance.decisionNote ? (
                    <Detail label={x.decisionNote} value={clearance.decisionNote} />
                  ) : null}
                </dl>
                {canOpenClearance ? (
                  <div className="border-t border-line px-5 py-3.5 sm:px-6">
                    <Link
                      href={`/finance/clearance/${clearance.id}`}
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
                <Truck className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{n.payTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{n.payBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {invoice.status === "PAID" ? (
                <Badge tone="success" dot>
                  {n.statuses.PAID}
                </Badge>
              ) : invoice.status === "APPROVED" ? (
                canPayNow ? (
                  <SupplierInvoicePayForm
                    t={t}
                    invoiceId={invoice.id}
                    onPaid={() => {
                      setToast(n.savedPaid);
                      void reload();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <p className="text-[12.5px] text-muted">{n.approveBody}</p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

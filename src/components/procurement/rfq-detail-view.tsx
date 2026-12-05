"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { QuotationForm } from "@/components/procurement/quotation-form";
import { AwardForm } from "@/components/procurement/award-form";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  rfqNumber,
} from "@/lib/procurement/format";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

export type RfqDetailLine = {
  id: string;
  description: string;
  quantity: string;
  unit: string | null;
  estimatedUnitPrice: string;
};

export type RfqDetailQuotation = {
  id: string;
  supplierName: string;
  receivedAt: string;
  total: string;
  status: string;
  notes: string | null;
  lines: {
    id: string;
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  }[];
};

export type RfqDetailData = {
  id: string;
  seq: number | null;
  issuedAt: string;
  deadline: string | null;
  status: string;
  notes: string | null;
  createdByName: string | null;
  requisition: { id: string; purpose: string; lines: RfqDetailLine[] };
  quotations: RfqDetailQuotation[];
  purchaseOrder: { id: string; seq: number | null; orderDate: string; status: string } | null;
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

export function RfqDetailView({
  t,
  locale,
  initialRfq,
  initialSuppliers,
  savedMessage,
  canQuote,
  canAward,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRfq: RfqDetailData | null;
  initialSuppliers: { id: string; label: string }[];
  savedMessage: string | null;
  canQuote: boolean;
  canAward: boolean;
}) {
  const r = t.procurement.rfqs;
  const router = useRouter();
  const [rfq, setRfq] = useState<RfqDetailData | null>(initialRfq);
  const [suppliers, setSuppliers] = useState<{ id: string; label: string }[]>([]);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const [initialSupplierOptions] = useState(initialSuppliers);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const rfqId = initialRfq?.id ?? null;

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge || !rfqId) return;
    try {
      const row = await bridge.getRecord({ resource: "Rfq", id: rfqId });
      if (!row) {
        setRfq((current) => current ?? null);
        return;
      }
      const requisitionId = asString(row.requisitionId);
      const [requisition, requisitionLines, quotations, quotationLines, vendors, orders] =
        await Promise.all([
          bridge.getRecord({ resource: "Requisition", id: requisitionId }),
          bridge.listRecords({ resource: "RequisitionLine", limit: 500, where: { requisitionId } }),
          bridge.listRecords({ resource: "Quotation", limit: 500, where: { rfqId } }),
          bridge.listRecords({ resource: "QuotationLine", limit: 5000 }),
          bridge.listRecords({ resource: "Supplier", limit: 5000 }),
          bridge.listRecords({ resource: "PurchaseOrder", limit: 50, where: { rfqId } }),
        ]);

      const supplierNames = new Map(
        vendors.map((vendor) => [asString(vendor.id), asString(vendor.name)]),
      );
      const quotationIds = new Set(quotations.map((quotation) => asString(quotation.id)));
      const linesByQuotation = new Map<string, RfqDetailQuotation["lines"]>();
      for (const line of quotationLines) {
        const quotationId = asString(line.quotationId);
        if (!quotationIds.has(quotationId)) continue;
        const bucket = linesByQuotation.get(quotationId) ?? [];
        bucket.push({
          id: asString(line.id),
          description: asString(line.description),
          quantity: String(line.quantity ?? "0"),
          unitPrice: String(line.unitPrice ?? "0"),
          lineTotal: String(line.lineTotal ?? "0"),
        });
        linesByQuotation.set(quotationId, bucket);
      }

      const order = orders[0];
      setRfq({
        id: rfqId,
        seq: typeof row.seq === "number" ? row.seq : null,
        issuedAt: toDateString(row.issuedAt) ?? "",
        deadline: toDateString(row.deadline),
        status: asString(row.status) || "OPEN",
        notes: nullable(row.notes),
        createdByName: null,
        requisition: {
          id: requisitionId,
          purpose: asString(requisition?.purpose) || "—",
          lines: requisitionLines.map((line) => ({
            id: asString(line.id),
            description: asString(line.description),
            quantity: String(line.quantity ?? "0"),
            unit: nullable(line.unit),
            estimatedUnitPrice: String(line.estimatedUnitPrice ?? "0"),
          })),
        },
        quotations: quotations
          .map((quotation) => {
            const id = asString(quotation.id);
            return {
              id,
              supplierName: supplierNames.get(asString(quotation.supplierId)) ?? "—",
              receivedAt: toDateString(quotation.receivedAt) ?? "",
              total: String(quotation.total ?? "0"),
              status: asString(quotation.status) || "RECEIVED",
              notes: nullable(quotation.notes),
              lines: linesByQuotation.get(id) ?? [],
            };
          })
          .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)),
        purchaseOrder: order
          ? {
              id: asString(order.id),
              seq: typeof order.seq === "number" ? order.seq : null,
              orderDate: toDateString(order.orderDate) ?? "",
              status: asString(order.status) || "SUBMITTED",
            }
          : null,
      });
      setLocal(true);

      if (canQuote) {
        const quoted = new Set(quotations.map((quotation) => asString(quotation.supplierId)));
        setSuppliers(
          vendors
            .filter((vendor) => vendor.isActive !== false && !quoted.has(asString(vendor.id)))
            .map((vendor) => ({ id: asString(vendor.id), label: asString(vendor.name) }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        );
      }
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [rfqId, canQuote]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!rfq) {
    return (
      <div className="mx-auto max-w-[900px]">
        <section className="card p-6">
          <FormAlert tone="error">{t.procurement.validation.notFound}</FormAlert>
        </section>
      </div>
    );
  }

  const isOpen = rfq.status === "OPEN";
  const label =
    rfq.seq !== null ? rfqNumber(rfq.seq, new Date(rfq.issuedAt)) : "—";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={r.title}
        period={formatDay(rfq.issuedAt, localeKey)}
        filters={[label, r.statuses[rfq.status as keyof typeof r.statuses] ?? rfq.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={rfq.requisition.purpose}
          description={`${label} · ${formatDay(rfq.issuedAt, localeKey)}`}
          backHref="/procurement/rfqs"
          backLabel={r.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {toast ? (
        <div className="print-hidden">
          <FlashToast>{toast}</FlashToast>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{r.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{label}</p>
              </div>
              <StatusBadge
                status={procurementStatusKey(rfq.status)}
                label={r.statuses[rfq.status as keyof typeof r.statuses] ?? rfq.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={r.requisition}
                value={
                  <Link
                    href={`/procurement/requisitions/${rfq.requisition.id}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {rfq.requisition.purpose}
                  </Link>
                }
              />
              <Detail label={r.createdBy} value={rfq.createdByName} />
              <Detail label={r.issuedAt} value={formatDay(rfq.issuedAt, localeKey)} />
              <Detail
                label={r.deadline}
                value={rfq.deadline ? formatDay(rfq.deadline, localeKey) : null}
              />
              <Detail label={r.notes} value={rfq.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.linesTitle}</h2>
            </div>
            <Table minWidth="min-w-[700px]">
              <thead>
                <tr>
                  <Th>{t.procurement.requisitions.lineDescription}</Th>
                  <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                  <Th>{t.procurement.requisitions.lineUnit}</Th>
                  <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                </tr>
              </thead>
              <tbody>
                {rfq.requisition.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.quantity)}
                    </Td>
                    <Td className="text-muted">{line.unit ?? "—"}</Td>
                    <Td align="right" className="whitespace-nowrap text-muted">
                      {formatTzs(line.estimatedUnitPrice)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.quotationsTitle}</h2>
            </div>
            {rfq.quotations.length === 0 ? (
              <p className="px-5 py-6 text-[12.5px] text-muted">{r.noQuotations}</p>
            ) : (
              <ul className="divide-y divide-line">
                {rfq.quotations.map((quotation) => (
                  <li key={quotation.id} className="space-y-3 px-5 py-4 sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[13.5px] font-semibold text-navy">{quotation.supplierName}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {r.receivedAt}: {formatDay(quotation.receivedAt, localeKey)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-navy">
                          {formatTzs(quotation.total)}
                        </span>
                        <StatusBadge
                          status={procurementStatusKey(quotation.status)}
                          label={
                            r.quotationStatuses[
                              quotation.status as keyof typeof r.quotationStatuses
                            ] ?? quotation.status
                          }
                        />
                      </div>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-line">
                      <Table minWidth="min-w-[560px]">
                        <thead>
                          <tr>
                            <Th>{t.procurement.requisitions.lineDescription}</Th>
                            <Th align="right">{t.procurement.requisitions.lineQuantity}</Th>
                            <Th align="right">{t.procurement.requisitions.lineUnitPrice}</Th>
                            <Th align="right">{t.procurement.requisitions.lineTotal}</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {quotation.lines.map((line) => (
                            <Tr key={line.id}>
                              <Td className="text-navy">{line.description}</Td>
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
                    </div>
                    {quotation.notes ? (
                      <p className="text-[12px] text-muted">{quotation.notes}</p>
                    ) : null}
                    {canAward && isOpen && quotation.status === "RECEIVED" ? (
                      <div className="print-hidden rounded-lg border border-line bg-canvas/40 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                          {r.awardTitle}
                        </p>
                        <AwardForm
                          t={t}
                          rfqId={rfq.id}
                          quotationId={quotation.id}
                          onAwarded={(orderId) => {
                            setToast(t.procurement.purchaseOrders.savedCreated);
                            void (async () => {
                              // Offline the awarded order page cannot be fetched, so
                              // stay on the RFQ; the outbox uploads the award later.
                              if (orderId && !(await desktopIsOffline())) {
                                router.push(`/procurement/purchase-orders/${orderId}`);
                                return;
                              }
                              await reload();
                            })();
                          }}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          {rfq.purchaseOrder ? (
            <section className="card">
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-success" aria-hidden />
                  <h2 className="section-title">{t.procurement.purchaseOrders.title}</h2>
                </div>
                <p className="mt-1 text-[12px] leading-5 text-muted">{r.awardBody}</p>
              </div>
              <div className="p-5">
                <Link
                  href={`/procurement/purchase-orders/${rfq.purchaseOrder.id}`}
                  className="block rounded-lg border border-line bg-canvas/60 px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                >
                  {rfq.purchaseOrder.seq !== null
                    ? purchaseOrderNumber(rfq.purchaseOrder.seq, new Date(rfq.purchaseOrder.orderDate))
                    : "—"}
                </Link>
              </div>
            </section>
          ) : null}

          {canQuote && isOpen ? (
            <section className="card print-hidden">
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-orange-600" aria-hidden />
                  <h2 className="section-title">{r.recordTitle}</h2>
                </div>
                <p className="mt-1 text-[12px] leading-5 text-muted">{r.recordBody}</p>
              </div>
              <div className="p-5">
                {(local ? suppliers : initialSupplierOptions).length === 0 ? (
                  <p className="text-[12.5px] text-muted">
                    {rfq.quotations.length > 0 ? r.allQuoted : t.procurement.suppliers.noResults}
                  </p>
                ) : (
                  <QuotationForm
                    t={t}
                    rfqId={rfq.id}
                    requisitionLines={rfq.requisition.lines.map((line) => ({
                      description: line.description,
                      quantity: Number(line.quantity),
                    }))}
                    suppliers={local ? suppliers : initialSupplierOptions}
                    onRecorded={() => {
                      setToast(r.quotationSaved);
                      void reload();
                    }}
                  />
                )}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

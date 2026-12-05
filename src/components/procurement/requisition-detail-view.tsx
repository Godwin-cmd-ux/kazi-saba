"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardCheck, FileText, ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { RequisitionDecision } from "@/components/procurement/requisition-decision";
import { RfqCreateForm } from "@/components/procurement/rfq-create-form";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  requisitionNumber,
  rfqNumber,
} from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type RequisitionDetailLine = {
  id: string;
  description: string;
  quantity: string;
  unit: string | null;
  estimatedUnitPrice: string;
  lineTotal: string;
  sortOrder: number;
};

export type RequisitionDetailData = {
  id: string;
  seq: number | null;
  requestDate: string;
  neededBy: string | null;
  purpose: string;
  justification: string | null;
  notes: string | null;
  priority: string;
  status: string;
  estimatedTotal: string;
  departmentName: string | null;
  createdByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: RequisitionDetailLine[];
  rfq: { id: string; seq: number | null; issuedAt: string } | null;
  purchaseOrder: { id: string; seq: number | null; orderDate: string } | null;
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

export function RequisitionDetailView({
  t,
  locale,
  initialRequisition,
  savedMessage,
  canDecide,
  isCreator,
  canCreateRfq,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialRequisition: RequisitionDetailData;
  savedMessage: string | null;
  canDecide: boolean;
  isCreator: boolean;
  canCreateRfq: boolean;
}) {
  const r = t.procurement.requisitions;
  const [requisition, setRequisition] = useState(initialRequisition);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, lines, departments, rfqs, orders] = await Promise.all([
        bridge.getRecord({ resource: "Requisition", id: initialRequisition.id }),
        bridge.listRecords({
          resource: "RequisitionLine",
          limit: 500,
          where: { requisitionId: initialRequisition.id },
        }),
        bridge.listRecords({ resource: "Department", limit: 500 }).catch(() => []),
        bridge.listRecords({
          resource: "Rfq",
          limit: 50,
          where: { requisitionId: initialRequisition.id },
        }),
        bridge.listRecords({
          resource: "PurchaseOrder",
          limit: 50,
          where: { requisitionId: initialRequisition.id },
        }),
      ]);
      if (!row) return;
      const department = departments.find(
        (entry) => asString(entry.id) === asString(row.departmentId),
      );
      const rfq = rfqs[0];
      const order = orders[0];
      setRequisition((current) => ({
        ...current,
        requestDate: toDateString(row.requestDate) ?? current.requestDate,
        neededBy: toDateString(row.neededBy),
        purpose: asString(row.purpose) || current.purpose,
        justification: nullable(row.justification),
        notes: nullable(row.notes),
        priority: asString(row.priority) || "NORMAL",
        status: asString(row.status) || "SUBMITTED",
        estimatedTotal: String(row.estimatedTotal ?? current.estimatedTotal),
        departmentName: department
          ? asString(locale === "sw" ? department.nameSw : department.name) ||
            asString(department.name)
          : current.departmentName,
        decidedAt: toDateString(row.decidedAt),
        decisionNote: nullable(row.decisionNote),
        lines: lines
          .map((line) => ({
            id: asString(line.id),
            description: asString(line.description),
            quantity: String(line.quantity ?? "0"),
            unit: nullable(line.unit),
            estimatedUnitPrice: String(line.estimatedUnitPrice ?? "0"),
            lineTotal: String(line.lineTotal ?? "0"),
            sortOrder: typeof line.sortOrder === "number" ? line.sortOrder : 0,
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
        rfq: rfq
          ? {
              id: asString(rfq.id),
              seq: typeof rfq.seq === "number" ? rfq.seq : null,
              issuedAt: toDateString(rfq.issuedAt) ?? "",
            }
          : null,
        purchaseOrder: order
          ? {
              id: asString(order.id),
              seq: typeof order.seq === "number" ? order.seq : null,
              orderDate: toDateString(order.orderDate) ?? "",
            }
          : null,
      }));
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialRequisition.id, locale]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isPending = requisition.status === "SUBMITTED";
  const label =
    requisition.seq !== null
      ? requisitionNumber(requisition.seq, new Date(requisition.requestDate))
      : "—";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={`${r.title}: ${requisition.purpose}`}
        period={formatDay(requisition.requestDate, localeKey)}
        filters={[label, r.statuses[requisition.status as keyof typeof r.statuses] ?? requisition.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={requisition.purpose}
          description={`${label} · ${formatDay(requisition.requestDate, localeKey)}`}
          backHref="/procurement/requisitions"
          backLabel={r.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {toast ? <div className="print-hidden"><FlashToast>{toast}</FlashToast></div> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{r.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{label}</p>
              </div>
              <StatusBadge
                status={procurementStatusKey(requisition.status)}
                label={r.statuses[requisition.status as keyof typeof r.statuses] ?? requisition.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={r.department} value={requisition.departmentName} />
              <Detail
                label={r.priority}
                value={r.priorities[requisition.priority as "NORMAL" | "URGENT"] ?? requisition.priority}
              />
              <Detail
                label={r.neededBy}
                value={requisition.neededBy ? formatDay(requisition.neededBy, localeKey) : null}
              />
              <Detail label={r.createdBy} value={requisition.createdByName} />
              <Detail label={r.estimatedTotal} value={formatTzs(requisition.estimatedTotal)} />
              <Detail label={r.notes} value={requisition.notes} />
              <Detail label={r.justification} value={requisition.justification} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.lines}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{r.lineDescription}</Th>
                  <Th align="right">{r.lineQuantity}</Th>
                  <Th>{r.lineUnit}</Th>
                  <Th align="right">{r.lineUnitPrice}</Th>
                  <Th align="right">{r.lineTotal}</Th>
                </tr>
              </thead>
              <tbody>
                {requisition.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.quantity)}
                    </Td>
                    <Td className="text-muted">{line.unit ?? "—"}</Td>
                    <Td align="right" className="whitespace-nowrap text-muted">
                      {formatTzs(line.estimatedUnitPrice)}
                    </Td>
                    <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                      {formatTzs(line.lineTotal)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 sm:px-6">
              <span className="text-[12px] font-medium text-muted">{r.totalEstimate}</span>
              <span className="text-[14px] font-semibold text-navy">
                {formatTzs(requisition.estimatedTotal)}
              </span>
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={isPending ? "card print-hidden" : "card"}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{r.decisionTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.decisionBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{r.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <RequisitionDecision
                    t={t}
                    requisitionId={requisition.id}
                    onDecided={(decision) => {
                      setToast(decision === "approve" ? r.savedApproved : r.savedRejected);
                      void reload();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={r.status}
                    value={
                      <StatusBadge
                        status={procurementStatusKey(requisition.status)}
                        label={r.statuses[requisition.status as keyof typeof r.statuses] ?? requisition.status}
                      />
                    }
                  />
                  <Detail label={r.decidedBy} value={requisition.decidedByName} />
                  <Detail
                    label={r.decidedOn}
                    value={requisition.decidedAt ? formatDayTime(requisition.decidedAt, localeKey) : null}
                  />
                  <Detail label={r.decisionNote} value={requisition.decisionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{r.sourcingTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.sourcingBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {requisition.status === "APPROVED" ? (
                requisition.rfq ? (
                  <Link
                    href={`/procurement/rfqs/${requisition.rfq.id}`}
                    className="block rounded-lg border border-line bg-canvas/60 px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                  >
                    {r.rfqOpen} ·{" "}
                    {requisition.rfq.seq !== null
                      ? rfqNumber(requisition.rfq.seq, new Date(requisition.rfq.issuedAt))
                      : "—"}
                  </Link>
                ) : canCreateRfq ? (
                  <div className="print-hidden">
                    <RfqCreateForm t={t} requisitionId={requisition.id} />
                  </div>
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <p className="text-[12.5px] text-muted">{r.awaitingApproval}</p>
              )}

              {requisition.purchaseOrder ? (
                <Link
                  href={`/procurement/purchase-orders/${requisition.purchaseOrder.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShoppingCart className="h-3.5 w-3.5" aria-hidden />
                    {t.procurement.purchaseOrders.title}
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    {requisition.purchaseOrder.seq !== null
                      ? purchaseOrderNumber(
                          requisition.purchaseOrder.seq,
                          new Date(requisition.purchaseOrder.orderDate),
                        )
                      : "—"}
                  </span>
                </Link>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

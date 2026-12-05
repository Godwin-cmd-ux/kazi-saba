"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ClipboardCheck, Truck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { ReceiptPostForm } from "@/components/procurement/receipt-post-form";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import {
  goodsReceiptNumber,
  procurementStatusKey,
  purchaseOrderNumber,
} from "@/lib/procurement/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type GoodsReceiptDetailData = {
  id: string;
  seq: number | null;
  poId: string;
  poLabel: string;
  supplierName: string;
  receivedAt: string;
  deliveryNoteRef: string | null;
  notes: string | null;
  status: string;
  createdByName: string | null;
  inspectedByName: string | null;
  inspectedAt: string | null;
  inspectionNote: string | null;
  lines: {
    id: string;
    description: string;
    ordered: string;
    quantity: string;
    createdAt: string;
  }[];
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

export function GoodsReceiptDetailView({
  t,
  locale,
  initialReceipt,
  savedMessage,
  canPost,
  isCreator,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialReceipt: GoodsReceiptDetailData | null;
  savedMessage: string | null;
  canPost: boolean;
  isCreator: boolean;
}) {
  const r = t.procurement.receipts;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [receipt, setReceipt] = useState(initialReceipt);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const receiptId = initialReceipt?.id ?? null;

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge || !receiptId) return;
    try {
      const row = await bridge.getRecord({ resource: "GoodsReceipt", id: receiptId });
      if (!row) return;
      const poId = asString(row.poId);
      const [order, lines, orderLines] = await Promise.all([
        bridge.getRecord({ resource: "PurchaseOrder", id: poId }),
        bridge.listRecords({ resource: "GoodsReceiptLine", limit: 500, where: { receiptId } }),
        bridge.listRecords({ resource: "PurchaseOrderLine", limit: 500, where: { poId } }),
      ]);
      const supplier = order
        ? await bridge.getRecord({ resource: "Supplier", id: asString(order.supplierId) })
        : null;
      const orderLineMap = new Map(orderLines.map((line) => [asString(line.id), line]));
      const orderDate = order ? toDateString(order.orderDate) : null;
      setReceipt({
        id: receiptId,
        seq: typeof row.seq === "number" ? row.seq : null,
        poId,
        poLabel:
          order && typeof order.seq === "number" && orderDate
            ? purchaseOrderNumber(order.seq, new Date(orderDate))
            : "—",
        supplierName: asString(supplier?.name) || "—",
        receivedAt: toDateString(row.receivedAt) ?? "",
        deliveryNoteRef: nullable(row.deliveryNoteRef),
        notes: nullable(row.notes),
        status: asString(row.status) || "PENDING",
        createdByName: null,
        inspectedByName: null,
        inspectedAt: toDateString(row.inspectedAt),
        inspectionNote: nullable(row.inspectionNote),
        lines: lines.map((line) => {
          const orderLine = orderLineMap.get(asString(line.poLineId));
          return {
            id: asString(line.id),
            description: asString(orderLine?.description) || "—",
            ordered: String(orderLine?.quantity ?? "0"),
            quantity: String(line.quantity ?? "0"),
            createdAt: toDateString(line.createdAt) ?? "",
          };
        }).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      });
      setLocal(true);
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [receiptId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!receipt) {
    return (
      <div className="mx-auto max-w-[900px]">
        <section className="card p-6">
          <FormAlert tone="error">{t.procurement.validation.notFound}</FormAlert>
        </section>
      </div>
    );
  }

  const isPending = receipt.status === "PENDING";
  const label =
    receipt.seq !== null ? goodsReceiptNumber(receipt.seq, new Date(receipt.receivedAt)) : "—";

  return (
    <div className="mx-auto max-w-[1050px] space-y-5">
      <ReportPrintHeader
        title={r.title}
        period={formatDay(receipt.receivedAt, localeKey)}
        filters={[label, receipt.supplierName, r.statuses[receipt.status as keyof typeof r.statuses] ?? receipt.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={receipt.supplierName}
          description={`${label} · ${formatDay(receipt.receivedAt, localeKey)}`}
          backHref="/procurement/receipts"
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
                status={procurementStatusKey(receipt.status)}
                label={r.statuses[receipt.status as keyof typeof r.statuses] ?? receipt.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={r.po}
                value={
                  <Link
                    href={`/procurement/purchase-orders/${receipt.poId}`}
                    className="font-mono text-[12px] text-navy hover:text-orange-700 hover:underline"
                  >
                    {receipt.poLabel}
                  </Link>
                }
              />
              <Detail label={r.createdBy} value={receipt.createdByName} />
              <Detail label={r.deliveryNote} value={receipt.deliveryNoteRef} />
              <Detail label={r.notes} value={receipt.notes} />
              <Detail label={r.inspectedBy} value={receipt.inspectedByName} />
              <Detail
                label={r.inspectedOn}
                value={receipt.inspectedAt ? formatDayTime(receipt.inspectedAt, localeKey) : null}
              />
              <Detail label={r.inspectionNote} value={receipt.inspectionNote} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4 sm:px-6">
              <Truck className="h-4 w-4 text-navy" aria-hidden />
              <h2 className="section-title">{r.lines}</h2>
            </div>
            <Table minWidth="min-w-[640px]">
              <thead>
                <tr>
                  <Th>{r.lineItem}</Th>
                  <Th align="right">{r.ordered}</Th>
                  <Th align="right">{r.receivedNow}</Th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.ordered)}
                    </Td>
                    <Td align="right" className="font-semibold text-navy">
                      {Number(line.quantity)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={isPending ? "card print-hidden" : "card"}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{r.postTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.postBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator && local ? (
                  <FormAlert tone="error">{r.selfPost}</FormAlert>
                ) : canPost ? (
                  <ReceiptPostForm
                    t={t}
                    receiptId={receipt.id}
                    onPosted={() => {
                      setToast(r.posted);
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
                        status={procurementStatusKey(receipt.status)}
                        label={r.statuses[receipt.status as keyof typeof r.statuses] ?? receipt.status}
                      />
                    }
                  />
                  <Detail label={r.inspectedBy} value={receipt.inspectedByName} />
                  <Detail
                    label={r.inspectedOn}
                    value={receipt.inspectedAt ? formatDayTime(receipt.inspectedAt, localeKey) : null}
                  />
                </dl>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

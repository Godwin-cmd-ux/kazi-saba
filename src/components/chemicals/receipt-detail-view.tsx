"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, ClipboardList } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { ReceiptPostForm } from "@/components/chemicals/receipt-post-form";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { chemicalStatusKey, formatQty, receiptNumber } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type ReceiptDetailLine = {
  id: string;
  chemicalCode: string;
  chemicalName: string;
  baseUnit: string;
  batchId: string | null;
  batchNumber: string;
  locationName: string;
  quantity: string;
  expiryDate: string | null;
  sdsVersion: string | null;
  unitCostTzs: string | null;
};

export type ReceiptDetailData = {
  id: string;
  seq: number | null;
  receivedDate: string;
  supplierName: string;
  deliveryNoteRef: string | null;
  status: string;
  notes: string | null;
  createdByName: string | null;
  postedByName: string | null;
  postedAt: string | null;
  lines: ReceiptDetailLine[];
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullable(value: unknown): string | null {
  const text = asString(value);
  return text.length > 0 ? text : null;
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

function receiptLabel(seq: number | null, date: string): string {
  return seq !== null ? receiptNumber(seq, new Date(date)) : "—";
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function ReceiptDetailView({
  t,
  locale,
  initialReceipt,
  savedMessage,
  canPost,
  isCreator,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialReceipt: ReceiptDetailData;
  savedMessage: string | null;
  canPost: boolean;
  isCreator: boolean;
}) {
  const [receipt, setReceipt] = useState(initialReceipt);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, lines, chemicals, batches, locations] = await Promise.all([
        bridge.getRecord({ resource: "ChemicalReceipt", id: initialReceipt.id }),
        bridge.listRecords({
          resource: "ChemicalReceiptLine",
          limit: 500,
          where: { receiptId: initialReceipt.id },
        }),
        bridge.listRecords({ resource: "Chemical", limit: 5000 }),
        bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
        bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
      ]);
      if (!row) return;
      const chemicalsById = new Map(chemicals.map((entry) => [asString(entry.id), entry]));
      const batchesById = new Map(batches.map((entry) => [asString(entry.id), entry]));
      const locationsById = new Map(locations.map((entry) => [asString(entry.id), entry]));
      setReceipt({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        receivedDate: dateString(row.receivedDate) ?? initialReceipt.receivedDate,
        supplierName: asString(row.supplierName),
        deliveryNoteRef: nullable(row.deliveryNoteRef),
        status: asString(row.status) || "PENDING",
        notes: nullable(row.notes),
        createdByName: initialReceipt.createdByName,
        postedByName: row.postedById ? initialReceipt.postedByName : null,
        postedAt: dateString(row.postedAt),
        lines: lines
          // The server orders receipt lines by when they were recorded; sorting
          // the mirrored rows by their ids would scramble them.
          .sort((a, b) =>
            (dateString(a.createdAt) ?? "").localeCompare(dateString(b.createdAt) ?? ""),
          )
          .map((line) => {
            const chemical = chemicalsById.get(asString(line.chemicalId));
            const batch = batchesById.get(asString(line.batchId));
            const location = locationsById.get(asString(line.locationId));
            return {
              id: asString(line.id),
              chemicalCode: asString(chemical?.code),
              chemicalName: asString(chemical?.name),
              baseUnit: asString(chemical?.baseUnit) || "KG",
              batchId: batch ? asString(batch.id) : nullable(line.batchId),
              batchNumber: asString(line.batchNumber),
              locationName: asString(location?.name) || "—",
              quantity: String(line.quantity ?? "0"),
              expiryDate: dateString(line.expiryDate),
              sdsVersion: nullable(line.sdsVersion),
              unitCostTzs: line.unitCostTzs === null || line.unitCostTzs === undefined
                ? null
                : String(line.unitCostTzs),
            };
          }),
      });
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialReceipt.createdByName, initialReceipt.id, initialReceipt.postedByName, initialReceipt.receivedDate]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isPending = receipt.status === "PENDING";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.receipts.number}: ${receiptLabel(receipt.seq, receipt.receivedDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(receipt.receivedDate, localeKey)}
        printFilters={[receipt.supplierName, t.chemicals.receipts.statuses[receipt.status as keyof typeof t.chemicals.receipts.statuses] ?? receipt.status]}
        eyebrow={t.chemicals.eyebrow}
        title={receipt.supplierName}
        description={`${receiptLabel(receipt.seq, receipt.receivedDate)} · ${formatDay(receipt.receivedDate, localeKey)}`}
        backHref="/chemicals/receipts"
        backLabel={t.chemicals.receipts.backToList}
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.receipts.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {receiptLabel(receipt.seq, receipt.receivedDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(receipt.status)}
                label={t.chemicals.receipts.statuses[receipt.status as keyof typeof t.chemicals.receipts.statuses] ?? receipt.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.receipts.date} value={formatDay(receipt.receivedDate, localeKey)} />
              <Detail label={t.chemicals.receipts.supplier} value={receipt.supplierName} />
              <Detail label={t.chemicals.receipts.deliveryNote} value={receipt.deliveryNoteRef} />
              <Detail label={t.chemicals.receipts.createdBy} value={receipt.createdByName} />
              <Detail label={t.chemicals.receipts.notes} value={receipt.notes} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.chemicals.receipts.lines}</h2>
            </div>
            <Table minWidth="min-w-[900px]">
              <thead>
                <tr>
                  <Th>{t.chemicals.receipts.lineChemical}</Th>
                  <Th>{t.chemicals.receipts.lineBatchNumber}</Th>
                  <Th>{t.chemicals.receipts.lineLocation}</Th>
                  <Th align="right">{t.chemicals.receipts.lineQuantity}</Th>
                  <Th>{t.chemicals.receipts.lineExpiry}</Th>
                  <Th>{t.chemicals.receipts.lineSds}</Th>
                  <Th align="right">{t.chemicals.receipts.lineCost}</Th>
                </tr>
              </thead>
              <tbody>
                {receipt.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td>
                      <span className="font-semibold text-navy">{line.chemicalName}</span>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">{line.chemicalCode}</p>
                    </Td>
                    <Td className="font-mono text-[11.5px] text-muted">
                      {line.batchId ? (
                        <Link
                          href={`/chemicals/batches/${line.batchId}`}
                          className="hover:text-orange-700 hover:underline"
                        >
                          {line.batchNumber}
                        </Link>
                      ) : (
                        line.batchNumber
                      )}
                    </Td>
                    <Td className="text-muted">{line.locationName}</Td>
                    <Td align="right" className="font-semibold text-navy">
                      {formatQty(line.quantity, localeKey)}{" "}
                      {t.chemicals.units[line.baseUnit as keyof typeof t.chemicals.units] ?? line.baseUnit}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">
                      {line.expiryDate ? formatDay(line.expiryDate, localeKey) : "—"}
                    </Td>
                    <Td className="text-muted">{line.sdsVersion ?? "—"}</Td>
                    <Td align="right" className="text-muted">
                      {line.unitCostTzs !== null ? `${formatQty(line.unitCostTzs, localeKey, 2)} TZS` : "—"}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isPending ? (
                  <ClipboardList className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ClipboardCheck className="h-4 w-4 text-success" aria-hidden />
                )}
                <h2 className="section-title">{t.chemicals.receipts.postTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.receipts.postBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{t.chemicals.receipts.selfPost}</FormAlert>
                ) : canPost ? (
                  <ReceiptPostForm
                    t={t}
                    receiptId={receipt.id}
                    onPosted={() => {
                      setToast(t.chemicals.receipts.posted);
                      void reload();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.receipts.postedBy} value={receipt.postedByName} />
                  <Detail
                    label={t.chemicals.receipts.postedOn}
                    value={receipt.postedAt ? formatDayTime(receipt.postedAt, localeKey) : null}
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

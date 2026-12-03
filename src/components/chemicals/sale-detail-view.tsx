"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { FlashToast } from "@/components/ui/flash-toast";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatQty, saleNumber } from "@/lib/chemicals/format";
import { financeStatusKey } from "@/lib/finance/format";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { desktopBridge } from "@/lib/desktop/bridge";

type Clearance = React.ComponentProps<typeof ClearanceStatusCard>["clearance"];

export type SaleDetailData = {
  id: string;
  seq: number | null;
  saleDate: string;
  customerName: string;
  customerContact: string | null;
  batchId: string;
  batchNumber: string;
  chemicalCode: string;
  chemicalName: string;
  baseUnit: string;
  locationName: string;
  quantity: string;
  unitPriceTzs: string;
  status: string;
  notes: string | null;
  createdByName: string | null;
  createdAt: string | null;
};

function saleLabel(seq: number | null, date: string): string {
  return seq !== null ? saleNumber(seq, new Date(date)) : "—";
}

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

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function SaleDetailView({
  t,
  locale,
  initialSale,
  savedMessage,
  clearance,
  canOpenClearance,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialSale: SaleDetailData;
  savedMessage: string | null;
  clearance: Clearance;
  canOpenClearance: boolean;
}) {
  const [sale, setSale] = useState(initialSale);
  const toast = savedMessage;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, batches, chemicals, locations] = await Promise.all([
        bridge.getRecord({ resource: "ChemicalSale", id: initialSale.id }),
        bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
        bridge.listRecords({ resource: "Chemical", limit: 5000 }),
        bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
      ]);
      if (!row) return;
      const batch = batches.find((entry) => asString(entry.id) === asString(row.batchId));
      const chemical = batch
        ? chemicals.find((entry) => asString(entry.id) === asString(batch.chemicalId))
        : undefined;
      const location = batch
        ? locations.find((entry) => asString(entry.id) === asString(batch.locationId))
        : undefined;
      setSale((current) => ({
        ...current,
        saleDate: dateString(row.saleDate) ?? current.saleDate,
        customerName: asString(row.customerName),
        customerContact: nullable(row.customerContact),
        batchId: asString(row.batchId),
        batchNumber: asString(batch?.batchNumber) || current.batchNumber,
        chemicalCode: asString(chemical?.code) || current.chemicalCode,
        chemicalName: asString(chemical?.name) || current.chemicalName,
        baseUnit: asString(chemical?.baseUnit) || current.baseUnit,
        locationName: asString(location?.name) || current.locationName,
        quantity: String(row.quantity ?? current.quantity),
        unitPriceTzs: String(row.unitPriceTzs ?? current.unitPriceTzs),
        status: asString(row.status) || current.status,
        notes: nullable(row.notes),
        createdAt: dateString(row.createdAt),
      }));
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialSale.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const unit = t.chemicals.units[sale.baseUnit as keyof typeof t.chemicals.units] ?? sale.baseUnit;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <ReportPrintHeader
        title={t.chemicals.sales.title}
        filters={[sale.customerName, saleLabel(sale.seq, sale.saleDate), t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.chemicals.eyebrow}
          title={sale.customerName}
          description={`${saleLabel(sale.seq, sale.saleDate)} · ${formatDay(sale.saleDate, localeKey)}`}
          backHref="/chemicals/sales"
          backLabel={t.chemicals.sales.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="section-title">{t.chemicals.sales.number}</h2>
            <p className="mt-0.5 font-mono text-[11.5px] text-muted">
              {saleLabel(sale.seq, sale.saleDate)}
            </p>
          </div>
          <StatusBadge
            status={financeStatusKey(sale.status)}
            label={t.finance.statuses[sale.status as keyof typeof t.finance.statuses] ?? sale.status}
          />
        </div>
        <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-3 sm:p-6">
          <Detail label={t.chemicals.sales.date} value={formatDay(sale.saleDate, localeKey)} />
          <Detail label={t.chemicals.sales.customer} value={sale.customerName} />
          <Detail label={t.chemicals.sales.contact} value={sale.customerContact} />
          <Detail
            label={t.chemicals.sales.batch}
            value={
              <Link
                href={`/chemicals/batches/${sale.batchId}`}
                className="font-mono hover:text-orange-700 hover:underline"
              >
                {sale.batchNumber}
              </Link>
            }
          />
          <Detail label={t.chemicals.movements.chemical} value={`${sale.chemicalCode} · ${sale.chemicalName}`} />
          <Detail label={t.chemicals.stock.location} value={sale.locationName} />
          <Detail
            label={t.chemicals.sales.quantity}
            value={`${formatQty(sale.quantity, localeKey)} ${unit}`}
          />
          <Detail label={t.chemicals.sales.unitPrice} value={formatTzs(sale.unitPriceTzs)} />
          <Detail
            label={t.chemicals.sales.total}
            value={formatTzs(Number(sale.quantity) * Number(sale.unitPriceTzs))}
          />
          <Detail label={t.chemicals.movements.by} value={sale.createdByName} />
          <Detail
            label={t.chemicals.movements.date}
            value={sale.createdAt ? formatDayTime(sale.createdAt, localeKey) : null}
          />
          <Detail label={t.chemicals.sales.notes} value={sale.notes} />
        </dl>
      </section>

      <ClearanceStatusCard
        t={t}
        locale={locale}
        canOpen={canOpenClearance}
        clearance={clearance}
      />
    </div>
  );
}

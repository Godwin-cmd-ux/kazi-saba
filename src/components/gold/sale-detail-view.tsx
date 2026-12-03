"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { LocalClearanceCard } from "@/components/gold/local-clearance-card";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatTzs } from "@/lib/hr/format";
import { formatGrams, formatPurity, goldStatusKey, saleNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type SaleDetailRow = {
  id: string;
  seq: number | null;
  saleDate: string;
  buyerName: string;
  buyerContact: string | null;
  locationId: string;
  locationName: string;
  locationCode: string;
  grossWeight: number;
  purity: number;
  fineWeight: number;
  unitPriceTzs: number;
  totalTzs: number;
  paymentMethod: string;
  paymentReference: string | null;
  notes: string | null;
  status: string;
  createdByName: string | null;
  approvedByName: string | null;
};

export type ServerClearance = {
  id: string;
  seq: number;
  status: "PENDING" | "CLEARED" | "REJECTED";
  requestedAt: Date;
  requestedBy: { fullName: string };
  decidedAt: Date | null;
  decidedBy: { fullName: string } | null;
  decisionNote: string | null;
  events: {
    id: string;
    action: string;
    note: string | null;
    createdAt: Date;
    actor: { fullName: string };
  }[];
};

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

type LocalClearance = {
  status: "PENDING" | "CLEARED" | "REJECTED";
  requestedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

/** The sale file, rebuilt from the local snapshot while offline. */
export function SaleDetailView({
  t,
  locale,
  initialSale,
  initialClearance,
  canOpenClearance,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialSale: SaleDetailRow;
  initialClearance: ServerClearance | null;
  canOpenClearance: boolean;
  savedMessage: string | null;
}) {
  const s = t.gold.sales;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [sale, setSale] = useState(initialSale);
  const [clearanceLocal, setClearanceLocal] = useState<LocalClearance | null>(null);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [row, locations, clearances] = await Promise.all([
          bridge.getRecord({ resource: "GoldSale", id: initialSale.id }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
          bridge.listRecords({
            resource: "FinanceClearance",
            limit: 1,
            where: { sourceType: "gold_sale", sourceId: initialSale.id },
          }),
        ]);
        if (!row || cancelled) return;
        const record = row as Record<string, unknown>;
        const location = locations.find(
          (entry) => asString(entry.id) === asString(record.locationId),
        );
        setSale({
          ...initialSale,
          seq: record.seq === null || record.seq === undefined ? null : Number(record.seq),
          saleDate: asString(record.saleDate) || initialSale.saleDate,
          buyerName: asString(record.buyerName) || initialSale.buyerName,
          buyerContact: asString(record.buyerContact) || null,
          locationId: asString(record.locationId) || initialSale.locationId,
          locationName: location ? asString(location.name) : initialSale.locationName,
          locationCode: location ? asString(location.code) : initialSale.locationCode,
          grossWeight: toNumber(record.grossWeight),
          purity: toNumber(record.purity),
          fineWeight: toNumber(record.fineWeight),
          unitPriceTzs: toNumber(record.unitPriceTzs),
          totalTzs: toNumber(record.totalTzs),
          paymentMethod: asString(record.paymentMethod) || initialSale.paymentMethod,
          paymentReference: asString(record.paymentReference) || null,
          notes: asString(record.notes) || null,
          status: asString(record.status) || initialSale.status,
        });
        const clearance = clearances[0];
        if (clearance) {
          setClearanceLocal({
            status: (asString(clearance.status) || "PENDING") as LocalClearance["status"],
            requestedAt: asString(clearance.requestedAt) || null,
            decidedAt: asString(clearance.decidedAt) || null,
            decisionNote: asString(clearance.decisionNote) || null,
          });
        }
      } catch {
        // Keep the server-rendered file when no local profile is open.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialSale]);

  const number = sale.seq ? saleNumber(sale.seq, new Date(sale.saleDate)) : "—";

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <ReportPrintHeader
        title={number}
        filters={[sale.buyerName, s.statuses[sale.status as keyof typeof s.statuses] ?? sale.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.gold.eyebrow}
          title={number}
          description={sale.buyerName}
          backHref="/gold/sales"
          backLabel={s.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{s.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{number}</p>
              </div>
              <StatusBadge
                status={goldStatusKey(sale.status)}
                label={s.statuses[sale.status as keyof typeof s.statuses] ?? sale.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={s.buyer} value={sale.buyerName} />
              <Detail label={s.buyerContact} value={sale.buyerContact} />
              <Detail label={s.date} value={formatDay(sale.saleDate, localeKey)} />
              <Detail
                label={s.location}
                value={`${sale.locationName} (${sale.locationCode})`}
              />
              <Detail label={s.grossWeight} value={`${formatGrams(sale.grossWeight, localeKey)} g`} />
              <Detail label={s.purity} value={formatPurity(sale.purity, localeKey)} />
              <Detail label={s.fineWeight} value={`${formatGrams(sale.fineWeight, localeKey)} g`} />
              <Detail label={s.unitPrice} value={formatTzs(sale.unitPriceTzs)} />
              <Detail
                label={s.total}
                value={<span className="text-orange-700">{formatTzs(sale.totalTzs)}</span>}
              />
              <Detail
                label={s.paymentMethod}
                value={
                  t.gold.paymentMethods[sale.paymentMethod as keyof typeof t.gold.paymentMethods] ??
                  sale.paymentMethod
                }
              />
              <Detail label={s.paymentReference} value={sale.paymentReference} />
              <Detail label={s.createdBy} value={sale.createdByName} />
              <Detail label={s.notes} value={sale.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{s.fineWeight}</h2>
              </div>
              <p className="mt-1 text-[11.5px] text-muted">{s.createBody}</p>
            </div>
            <dl className="grid gap-3 p-5 sm:grid-cols-3 sm:p-6">
              <Detail label={s.grossWeight} value={`${formatGrams(sale.grossWeight, localeKey)} g`} />
              <Detail label={s.purity} value={formatPurity(sale.purity, localeKey)} />
              <Detail label={s.fineWeight} value={`${formatGrams(sale.fineWeight, localeKey)} g`} />
            </dl>
          </section>
        </div>

        <aside className="space-y-5">
          {clearanceLocal ? (
            <LocalClearanceCard
              t={t}
              locale={locale}
              status={clearanceLocal.status}
              requestedAt={clearanceLocal.requestedAt}
              decidedAt={clearanceLocal.decidedAt}
              decisionNote={clearanceLocal.decisionNote}
            />
          ) : initialClearance ? (
            <ClearanceStatusCard
              clearance={initialClearance}
              t={t}
              locale={locale}
              canOpen={canOpenClearance}
            />
          ) : (
            <section className="card p-5">
              <FormAlert tone="error">{t.gold.validation.notAllowed}</FormAlert>
            </section>
          )}

          <section className="card card-pad">
            <Detail
              label={s.total}
              value={<span className="text-[15px] font-bold text-navy">{formatTzs(sale.totalTzs)}</span>}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}

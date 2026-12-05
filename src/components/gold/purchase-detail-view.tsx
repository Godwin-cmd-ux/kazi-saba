"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { PackageCheck, Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { PurchaseCustodyForm } from "@/components/gold/purchase-custody-form";
import { ClearanceStatusCard } from "@/components/finance/clearance-status";
import { LocalClearanceCard } from "@/components/gold/local-clearance-card";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  formatGrams,
  formatPurity,
  goldStatusKey,
  kycNumber,
  lotNumber,
  purchaseNumber,
} from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import type { ServerClearance } from "@/components/gold/sale-detail-view";

export type PurchaseDetailRow = {
  id: string;
  seq: number | null;
  purchaseDate: string;
  kycId: string;
  kycSeq: number | null;
  sellerName: string;
  grossWeight: number;
  purity: number;
  fineWeight: number;
  unitPriceTzs: number;
  grossValue: number;
  deductions: number;
  netPayable: number;
  paymentMethod: string;
  paymentReference: string | null;
  notes: string | null;
  status: string;
  createdByName: string | null;
  approvedByName: string | null;
  receivedByName: string | null;
  custodyLocationName: string | null;
  lotSeq: number | null;
  receivedAt: string | null;
  custodyNote: string | null;
};

export type PurchaseLocation = { id: string; name: string; code: string };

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

/** The signed-in name, so an offline receipt shows who confirmed it. */
async function bridgeFullName(): Promise<string | null> {
  const bridge = desktopBridge();
  if (!bridge) return null;
  try {
    const status = await bridge.getStatus();
    return status.auth.fullName;
  } catch {
    return null;
  }
}

type LocalClearance = {
  status: "PENDING" | "CLEARED" | "REJECTED";
  requestedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
};

/** The purchase file, rebuilt from the local snapshot while offline. */
export function PurchaseDetailView({
  t,
  locale,
  initialPurchase,
  initialClearance,
  initialLocations,
  canOpenClearance,
  canReceivePermission,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialPurchase: PurchaseDetailRow;
  initialClearance: ServerClearance | null;
  initialLocations: PurchaseLocation[];
  canOpenClearance: boolean;
  canReceivePermission: boolean;
  savedMessage: string | null;
}) {
  const p = t.gold.purchases;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [purchase, setPurchase] = useState(initialPurchase);
  const [locations, setLocations] = useState<PurchaseLocation[]>(initialLocations);
  const [clearanceLocal, setClearanceLocal] = useState<LocalClearance | null>(null);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [row, departments, allLocations, kycs, lots, clearances] = await Promise.all([
          bridge.getRecord({ resource: "GoldPurchase", id: initialPurchase.id }),
          bridge.listRecords({ resource: "Department", limit: 200 }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
          bridge.listRecords({ resource: "SellerKyc", limit: 5000 }),
          bridge.listRecords({
            resource: "GoldLot",
            limit: 10,
            where: { purchaseId: initialPurchase.id },
          }),
          bridge.listRecords({
            resource: "FinanceClearance",
            limit: 1,
            where: { sourceType: "gold_purchase", sourceId: initialPurchase.id },
          }),
        ]);
        if (!row || cancelled) return;
        const record = row as Record<string, unknown>;
        const seller = kycs.find((entry) => asString(entry.id) === asString(record.kycId));
        const custody = allLocations.find(
          (entry) => asString(entry.id) === asString(record.custodyLocationId),
        );
        setPurchase({
          ...initialPurchase,
          seq: record.seq === null || record.seq === undefined ? null : Number(record.seq),
          purchaseDate: asString(record.purchaseDate) || initialPurchase.purchaseDate,
          kycId: asString(record.kycId) || initialPurchase.kycId,
          kycSeq: seller && typeof seller.seq === "number" ? seller.seq : initialPurchase.kycSeq,
          sellerName: seller ? asString(seller.legalName) : initialPurchase.sellerName,
          grossWeight: toNumber(record.grossWeight),
          purity: toNumber(record.purity),
          fineWeight: toNumber(record.fineWeight),
          unitPriceTzs: toNumber(record.unitPriceTzs),
          grossValue: toNumber(record.grossValue),
          deductions: toNumber(record.deductions),
          netPayable: toNumber(record.netPayable),
          paymentMethod: asString(record.paymentMethod) || initialPurchase.paymentMethod,
          paymentReference: asString(record.paymentReference) || null,
          notes: asString(record.notes) || null,
          status: asString(record.status) || initialPurchase.status,
          custodyLocationName: custody ? asString(custody.name) : null,
          lotSeq:
            lots[0] && typeof lots[0].seq === "number" ? lots[0].seq : initialPurchase.lotSeq,
          receivedAt: asString(record.receivedAt) || null,
          custodyNote: asString(record.custodyNote) || null,
        });
        const goldDepartmentIds = new Set(
          departments
            .filter((entry) => asString(entry.code) === "GOLD")
            .map((entry) => asString(entry.id)),
        );
        setLocations(
          allLocations
            .filter((entry) => goldDepartmentIds.has(asString(entry.departmentId)))
            .map((entry) => ({
              id: asString(entry.id),
              name: asString(entry.name),
              code: asString(entry.code),
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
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
  }, [initialPurchase, version]);

  const clearanceStatus = clearanceLocal?.status ?? initialClearance?.status ?? null;
  const canReceive =
    purchase.status === "APPROVED" && clearanceStatus === "CLEARED" && canReceivePermission;
  const number = purchase.seq
    ? purchaseNumber(purchase.seq, new Date(purchase.purchaseDate))
    : "—";

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={number}
        filters={[purchase.sellerName, p.statuses[purchase.status as keyof typeof p.statuses] ?? purchase.status]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.gold.eyebrow}
          title={number}
          description={purchase.sellerName}
          backHref="/gold/purchases"
          backLabel={p.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{p.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{number}</p>
              </div>
              <StatusBadge
                status={goldStatusKey(purchase.status)}
                label={p.statuses[purchase.status as keyof typeof p.statuses] ?? purchase.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={p.seller}
                value={
                  <Link
                    href={`/gold/kyc/${purchase.kycId}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {purchase.sellerName}
                    <span className="ml-1.5 font-mono text-[10.5px] text-muted">
                      {purchase.kycSeq ? kycNumber(purchase.kycSeq) : "—"}
                    </span>
                  </Link>
                }
              />
              <Detail label={p.date} value={formatDay(purchase.purchaseDate, localeKey)} />
              <Detail label={p.grossWeight} value={`${formatGrams(purchase.grossWeight, localeKey)} g`} />
              <Detail label={p.purity} value={formatPurity(purchase.purity, localeKey)} />
              <Detail label={p.fineWeight} value={`${formatGrams(purchase.fineWeight, localeKey)} g`} />
              <Detail label={p.unitPrice} value={formatTzs(purchase.unitPriceTzs)} />
              <Detail label={p.grossValue} value={formatTzs(purchase.grossValue)} />
              <Detail label={p.deductions} value={formatTzs(purchase.deductions)} />
              <Detail
                label={p.netPayable}
                value={<span className="text-orange-700">{formatTzs(purchase.netPayable)}</span>}
              />
              <Detail
                label={p.paymentMethod}
                value={
                  t.gold.paymentMethods[
                    purchase.paymentMethod as keyof typeof t.gold.paymentMethods
                  ] ?? purchase.paymentMethod
                }
              />
              <Detail label={p.paymentReference} value={purchase.paymentReference} />
              <Detail label={p.createdBy} value={purchase.createdByName} />
              <Detail label={p.notes} value={purchase.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{p.computationTitle}</h2>
              </div>
              <p className="mt-1 text-[11.5px] text-muted">{p.computationBody}</p>
            </div>
            <dl className="grid gap-3 p-5 sm:grid-cols-3 sm:p-6">
              <Detail label={p.grossWeight} value={`${formatGrams(purchase.grossWeight, localeKey)} g`} />
              <Detail label={p.purity} value={formatPurity(purchase.purity, localeKey)} />
              <Detail label={p.fineWeight} value={`${formatGrams(purchase.fineWeight, localeKey)} g`} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{p.custodyTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{p.custodyBody}</p>
            </div>
            {purchase.status === "RECEIVED" ? (
              <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
                <Detail label={p.custodyLocation} value={purchase.custodyLocationName} />
                <Detail
                  label={t.gold.inventory.lotNumber}
                  value={purchase.lotSeq ? lotNumber(purchase.lotSeq) : null}
                />
                <Detail label={p.receivedBy} value={purchase.receivedByName} />
                <Detail
                  label={p.approvedOn}
                  value={purchase.receivedAt ? formatDayTime(purchase.receivedAt, localeKey) : null}
                />
                <Detail label={p.custodyNote} value={purchase.custodyNote} />
              </dl>
            ) : purchase.status === "APPROVED" ? (
              <div className="p-5 sm:p-6 print-hidden">
                {canReceive ? (
                  <PurchaseCustodyForm
                    t={t}
                    purchaseId={purchase.id}
                    locations={locations.map((location) => ({
                      id: location.id,
                      label: `${location.name} (${location.code})`,
                    }))}
                    onReceived={() => {
                      setToast(p.savedReceived);
                      void (async () => {
                        const name = await bridgeFullName();
                        if (name) {
                          setPurchase((current) => ({ ...current, receivedByName: name }));
                        }
                        setVersion((value) => value + 1);
                      })();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )}
              </div>
            ) : (
              <p className="px-5 py-6 text-[12.5px] text-muted">{p.custodyPending}</p>
            )}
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
            <dl className="space-y-3">
              <Detail
                label={p.netPayable}
                value={
                  <span className="text-[15px] font-bold text-navy">{formatTzs(purchase.netPayable)}</span>
                }
              />
              <Detail
                label={p.paymentMethod}
                value={
                  t.gold.paymentMethods[
                    purchase.paymentMethod as keyof typeof t.gold.paymentMethods
                  ] ?? purchase.paymentMethod
                }
              />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

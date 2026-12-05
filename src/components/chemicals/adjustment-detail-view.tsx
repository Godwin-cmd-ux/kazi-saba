"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Layers, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { AdjustmentDecision } from "@/components/chemicals/adjustment-decision";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { adjustmentNumber, chemicalStatusKey, formatQty } from "@/lib/chemicals/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type AdjustmentDetailData = {
  id: string;
  seq: number | null;
  adjustmentDate: string;
  batchId: string;
  batchNumber: string;
  chemicalCode: string;
  chemicalName: string;
  baseUnit: string;
  locationName: string;
  type: string;
  quantity: string;
  reason: string;
  status: string;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  balance: number;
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

/** The signed-in name, so an offline decision shows who made it. */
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

function adjustmentLabel(seq: number | null, date: string): string {
  return seq !== null ? adjustmentNumber(seq, new Date(date)) : "—";
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export function AdjustmentDetailView({
  t,
  locale,
  initialAdjustment,
  savedMessage,
  canDecide,
  isRequester,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialAdjustment: AdjustmentDetailData;
  savedMessage: string | null;
  canDecide: boolean;
  isRequester: boolean;
}) {
  const [adjustment, setAdjustment] = useState(initialAdjustment);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, batches, chemicals, locations, movements] = await Promise.all([
        bridge.getRecord({ resource: "ChemicalAdjustment", id: initialAdjustment.id }),
        bridge.listRecords({ resource: "ChemicalBatch", limit: 20000 }),
        bridge.listRecords({ resource: "Chemical", limit: 5000 }),
        bridge.listRecords({ resource: "Location", limit: 500 }).catch(() => []),
        bridge.listRecords({
          resource: "ChemicalMovement",
          limit: 20000,
          where: { batchId: initialAdjustment.batchId },
        }),
      ]);
      if (!row) return;
      const batch = batches.find((entry) => asString(entry.id) === asString(row.batchId));
      const chemical = batch
        ? chemicals.find((entry) => asString(entry.id) === asString(batch.chemicalId))
        : undefined;
      const location = batch
        ? locations.find((entry) => asString(entry.id) === asString(batch.locationId))
        : undefined;
      const balance = movements.reduce((sum, movement) => {
        const type = asString(movement.type);
        const quantity = Number(movement.quantity) || 0;
        return sum + (type === "RECEIPT" || type === "ADJUSTMENT_POSITIVE" ? quantity : -quantity);
      }, 0);
      setAdjustment((current) => ({
        ...current,
        adjustmentDate: dateString(row.adjustmentDate) ?? current.adjustmentDate,
        batchId: asString(row.batchId),
        batchNumber: asString(batch?.batchNumber) || current.batchNumber,
        chemicalCode: asString(chemical?.code) || current.chemicalCode,
        chemicalName: asString(chemical?.name) || current.chemicalName,
        baseUnit: asString(chemical?.baseUnit) || current.baseUnit,
        locationName: asString(location?.name) || current.locationName,
        type: asString(row.type) || current.type,
        quantity: String(row.quantity ?? current.quantity),
        reason: asString(row.reason),
        status: asString(row.status) || current.status,
        decidedAt: dateString(row.decidedAt),
        decisionNote: nullable(row.decisionNote),
        balance,
      }));
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [initialAdjustment.batchId, initialAdjustment.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const isPending = adjustment.status === "PENDING";
  const unit = t.chemicals.units[adjustment.baseUnit as keyof typeof t.chemicals.units] ?? adjustment.baseUnit;

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.adjustments.number}: ${adjustmentLabel(adjustment.seq, adjustment.adjustmentDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(adjustment.adjustmentDate, localeKey)}
        printFilters={[adjustment.chemicalName, t.chemicals.adjustments.statuses[adjustment.status as keyof typeof t.chemicals.adjustments.statuses] ?? adjustment.status]}
        eyebrow={t.chemicals.eyebrow}
        title={adjustment.chemicalName}
        description={`${adjustmentLabel(adjustment.seq, adjustment.adjustmentDate)} · ${formatDay(adjustment.adjustmentDate, localeKey)}`}
        backHref="/chemicals/adjustments"
        backLabel={t.chemicals.adjustments.backToList}
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.adjustments.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {adjustmentLabel(adjustment.seq, adjustment.adjustmentDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(adjustment.status)}
                label={t.chemicals.adjustments.statuses[adjustment.status as keyof typeof t.chemicals.adjustments.statuses] ?? adjustment.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.adjustments.date} value={formatDay(adjustment.adjustmentDate, localeKey)} />
              <Detail
                label={t.chemicals.adjustments.batch}
                value={
                  <Link
                    href={`/chemicals/batches/${adjustment.batchId}`}
                    className="font-mono hover:text-orange-700 hover:underline"
                  >
                    {adjustment.batchNumber}
                  </Link>
                }
              />
              <Detail label={t.chemicals.stock.location} value={adjustment.locationName} />
              <Detail
                label={t.chemicals.movements.chemical}
                value={`${adjustment.chemicalCode} · ${adjustment.chemicalName}`}
              />
              <Detail
                label={t.chemicals.adjustments.type}
                value={
                  <Badge tone={adjustment.type === "POSITIVE" ? "success" : "danger"}>
                    {t.chemicals.adjustments.types[adjustment.type as keyof typeof t.chemicals.adjustments.types] ?? adjustment.type}
                  </Badge>
                }
              />
              <Detail
                label={t.chemicals.adjustments.quantity}
                value={`${formatQty(adjustment.quantity, localeKey)} ${unit}`}
              />
              <Detail
                label={t.chemicals.batches.balance}
                value={`${formatQty(adjustment.balance, localeKey)} ${unit}`}
              />
              <Detail label={t.chemicals.receipts.createdBy} value={adjustment.requestedByName} />
              <Detail label={t.chemicals.adjustments.reason} value={adjustment.reason} />
            </dl>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                {isPending ? (
                  <Layers className="h-4 w-4 text-orange-600" aria-hidden />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                )}
                <h2 className="section-title">{t.chemicals.adjustments.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{t.chemicals.adjustments.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isRequester ? (
                  <FormAlert tone="error">{t.chemicals.adjustments.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <AdjustmentDecision
                    t={t}
                    adjustmentId={adjustment.id}
                    onDecided={(decision) => {
                      setToast(
                        decision === "approve"
                          ? t.chemicals.adjustments.approved
                          : t.chemicals.adjustments.rejected,
                      );
                      void (async () => {
                        const decidedByName = await bridgeFullName();
                        if (decidedByName) {
                          setAdjustment((current) => ({ ...current, decidedByName }));
                        }
                        await reload();
                      })();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.adjustments.decidedBy} value={adjustment.decidedByName} />
                  <Detail
                    label={t.chemicals.adjustments.decidedOn}
                    value={adjustment.decidedAt ? formatDayTime(adjustment.decidedAt, localeKey) : null}
                  />
                  <Detail label={t.chemicals.issues.decisionNote} value={adjustment.decisionNote} />
                </dl>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

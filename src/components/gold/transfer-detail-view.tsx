"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRightLeft, PackageCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { TransferReceiveForm } from "@/components/gold/transfer-receive-form";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { formatGrams, formatPurity, goldStatusKey, transferNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type TransferDetailRow = {
  id: string;
  seq: number | null;
  transferDate: string;
  fromName: string;
  fromCode: string;
  toName: string;
  toCode: string;
  grossWeight: number;
  purity: number;
  fineWeight: number;
  status: string;
  notes: string | null;
  createdById: string;
  createdByName: string | null;
  receivedByName: string | null;
  receivedAt: string | null;
  receiveNote: string | null;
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

/** The transfer file, rebuilt from the local snapshot while offline. */
export function TransferDetailView({
  t,
  locale,
  initialTransfer,
  currentUserId,
  canBypassMakerChecker,
  canReceivePermission,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialTransfer: TransferDetailRow;
  currentUserId: string;
  canBypassMakerChecker: boolean;
  canReceivePermission: boolean;
  savedMessage: string | null;
}) {
  const tr = t.gold.transfers;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [transfer, setTransfer] = useState(initialTransfer);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [row, locations] = await Promise.all([
          bridge.getRecord({ resource: "GoldTransfer", id: initialTransfer.id }),
          bridge.listRecords({ resource: "Location", limit: 500 }),
        ]);
        if (!row || cancelled) return;
        const record = row as Record<string, unknown>;
        const names = new Map(locations.map((location) => [asString(location.id), location]));
        const from = names.get(asString(record.fromLocationId));
        const to = names.get(asString(record.toLocationId));
        setTransfer({
          ...initialTransfer,
          seq: record.seq === null || record.seq === undefined ? null : Number(record.seq),
          transferDate: asString(record.transferDate) || initialTransfer.transferDate,
          fromName: from ? asString(from.name) : initialTransfer.fromName,
          fromCode: from ? asString(from.code) : initialTransfer.fromCode,
          toName: to ? asString(to.name) : initialTransfer.toName,
          toCode: to ? asString(to.code) : initialTransfer.toCode,
          grossWeight: toNumber(record.grossWeight),
          purity: toNumber(record.purity),
          fineWeight: toNumber(record.fineWeight),
          status: asString(record.status) || initialTransfer.status,
          notes: asString(record.notes) || null,
          createdById: asString(record.createdById) || initialTransfer.createdById,
          receivedAt: asString(record.receivedAt) || null,
          receiveNote: asString(record.receiveNote) || null,
        });
      } catch {
        // Keep the server-rendered file when no local profile is open.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialTransfer, version]);

  const isInTransit = transfer.status === "IN_TRANSIT";
  const isCreator = transfer.createdById === currentUserId;
  const canReceive =
    isInTransit && (!isCreator || canBypassMakerChecker) && canReceivePermission;
  const number = transfer.seq ? transferNumber(transfer.seq, new Date(transfer.transferDate)) : "—";

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <ReportPageHeader
        printTitle={`${tr.number}: ${number}`}
        printLabel={t.common.print}
        printPeriod={formatDay(transfer.transferDate, localeKey)}
        printFilters={[tr.statuses[transfer.status as keyof typeof tr.statuses] ?? transfer.status]}
        eyebrow={t.gold.eyebrow}
        title={number}
        description={`${transfer.fromName} → ${transfer.toName}`}
        backHref="/gold/transfers"
        backLabel={tr.backToList}
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{tr.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{number}</p>
              </div>
              <StatusBadge
                status={goldStatusKey(transfer.status)}
                label={tr.statuses[transfer.status as keyof typeof tr.statuses] ?? transfer.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={tr.date} value={formatDay(transfer.transferDate, localeKey)} />
              <Detail label={tr.from} value={`${transfer.fromName} (${transfer.fromCode})`} />
              <Detail label={tr.to} value={`${transfer.toName} (${transfer.toCode})`} />
              <Detail
                label={tr.grossWeight}
                value={`${formatGrams(transfer.grossWeight, localeKey)} g`}
              />
              <Detail label={tr.purity} value={formatPurity(transfer.purity, localeKey)} />
              <Detail
                label={tr.fineWeight}
                value={`${formatGrams(transfer.fineWeight, localeKey)} g`}
              />
              <Detail label={tr.createdBy} value={transfer.createdByName} />
              <Detail label={tr.notes} value={transfer.notes} />
            </dl>
          </section>

          <section className={`card ${isInTransit ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{tr.receiveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{tr.receiveBody}</p>
            </div>
            <div className="p-5 sm:p-6">
              {isInTransit ? (
                isCreator ? (
                  <FormAlert tone="error">{tr.selfReceive}</FormAlert>
                ) : canReceive ? (
                  <TransferReceiveForm
                    t={t}
                    transferId={transfer.id}
                    onReceived={() => {
                      setToast(tr.savedReceived);
                      void (async () => {
                        const name = await bridgeFullName();
                        if (name) {
                          setTransfer((current) => ({ ...current, receivedByName: name }));
                        }
                        setVersion((value) => value + 1);
                      })();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  <Detail label={t.gold.purchases.receivedBy} value={transfer.receivedByName} />
                  <Detail
                    label={t.gold.purchases.approvedOn}
                    value={transfer.receivedAt ? formatDayTime(transfer.receivedAt, localeKey) : null}
                  />
                  <Detail label={tr.receiveNote} value={transfer.receiveNote} />
                </dl>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card card-pad">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-100/70 text-navy">
                <PackageCheck className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <h2 className="text-[13.5px] font-semibold text-navy">{tr.fineWeight}</h2>
                <p className="mt-1 text-[20px] font-bold leading-none tabular-nums text-navy">
                  {formatGrams(transfer.fineWeight, localeKey)} g
                </p>
                <p className="mt-2 text-[12px] leading-5 text-muted">{tr.body}</p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

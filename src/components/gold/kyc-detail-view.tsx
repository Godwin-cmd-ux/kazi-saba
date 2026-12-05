"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ShieldCheck, UserCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { KycDecision } from "@/components/gold/kyc-decision";
import type { Dictionary } from "@/i18n";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, kycNumber, purchaseNumber } from "@/lib/gold/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type KycDetailRow = {
  id: string;
  seq: number | null;
  legalName: string;
  sellerType: string;
  idType: string;
  idNumber: string;
  phone: string;
  email: string | null;
  address: string;
  beneficialOwner: string | null;
  licenceRef: string | null;
  sourceNotes: string | null;
  riskRating: string;
  pepStatus: boolean;
  sanctionsChecked: boolean;
  status: string;
  notes: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
  createdByName: string | null;
  createdAt: string;
};

export type KycPurchaseRow = {
  id: string;
  seq: number | null;
  purchaseDate: string;
  fineWeight: number;
  netPayable: number;
  status: string;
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

function fromRecord(row: Record<string, unknown>, fallback: KycDetailRow): KycDetailRow {
  const reviewedAt = asString(row.reviewedAt);
  return {
    ...fallback,
    seq: row.seq === null || row.seq === undefined ? null : Number(row.seq),
    legalName: asString(row.legalName) || fallback.legalName,
    idNumber: asString(row.idNumber) || fallback.idNumber,
    phone: asString(row.phone) || fallback.phone,
    riskRating: asString(row.riskRating) || fallback.riskRating,
    status: asString(row.status) || fallback.status,
    reviewNote: asString(row.reviewNote) || null,
    reviewedAt: reviewedAt || null,
    reviewedByName: asString(row.reviewedByName) || null,
  };
}

/** The seller's due-diligence file, rebuilt from the local snapshot. */
export function KycDetailView({
  t,
  locale,
  initialKyc,
  initialPurchases,
  canVerify,
  isCreator,
  canCreatePurchase,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialKyc: KycDetailRow;
  initialPurchases: KycPurchaseRow[];
  canVerify: boolean;
  isCreator: boolean;
  canCreatePurchase: boolean;
  savedMessage: string | null;
}) {
  const k = t.gold.kyc;
  const p = t.gold.purchases;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const [kyc, setKyc] = useState(initialKyc);
  const [purchases, setPurchases] = useState(initialPurchases);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const row = await bridge.getRecord({ resource: "SellerKyc", id: initialKyc.id });
        if (!row || cancelled) return;
        const local = fromRecord(row as Record<string, unknown>, initialKyc);
        const related = await bridge.listRecords({
          resource: "GoldPurchase",
          limit: 5000,
          where: { kycId: initialKyc.id },
        });
        if (cancelled) return;
        setKyc(local);
        setPurchases(
          related
            .map((purchase) => ({
              id: asString(purchase.id),
              seq: typeof purchase.seq === "number" ? purchase.seq : null,
              purchaseDate: asString(purchase.purchaseDate),
              fineWeight: Number(purchase.fineWeight ?? 0),
              netPayable: Number(purchase.netPayable ?? 0),
              status: asString(purchase.status) || "SUBMITTED",
            }))
            .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
            .slice(0, 10),
        );
      } catch {
        // Keep the server-rendered file when no local profile is open.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialKyc, version]);

  const isPending = kyc.status === "PENDING";
  const canDecide = isPending && canVerify;

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${k.title}: ${kyc.legalName}`}
        printLabel={t.common.print}
        printPeriod={kyc.seq ? kycNumber(kyc.seq) : "—"}
        printFilters={[k.statuses[kyc.status as keyof typeof k.statuses] ?? kyc.status]}
        eyebrow={t.gold.eyebrow}
        title={kyc.legalName}
        description={kyc.seq ? kycNumber(kyc.seq) : "—"}
        backHref="/gold/kyc"
        backLabel={k.backToList}
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">
                  {t.gold.sellerTypes[kyc.sellerType as keyof typeof t.gold.sellerTypes] ?? kyc.sellerType}
                </h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {kyc.seq ? kycNumber(kyc.seq) : "—"}
                </p>
              </div>
              <StatusBadge
                status={goldStatusKey(kyc.status)}
                label={k.statuses[kyc.status as keyof typeof k.statuses] ?? kyc.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={k.idType} value={t.gold.idTypes[kyc.idType as keyof typeof t.gold.idTypes] ?? kyc.idType} />
              <Detail label={k.idNumber} value={kyc.idNumber} />
              <Detail label={k.phone} value={kyc.phone} />
              <Detail label={k.email} value={kyc.email} />
              <Detail label={k.address} value={kyc.address} />
              <Detail label={k.beneficialOwner} value={kyc.beneficialOwner} />
              <Detail label={k.licenceRef} value={kyc.licenceRef} />
              <Detail
                label={k.riskRating}
                value={
                  <Badge
                    tone={
                      kyc.riskRating === "HIGH"
                        ? "danger"
                        : kyc.riskRating === "MEDIUM"
                          ? "warning"
                          : "success"
                    }
                  >
                    {t.gold.riskRatings[kyc.riskRating as keyof typeof t.gold.riskRatings] ?? kyc.riskRating}
                  </Badge>
                }
              />
              <Detail label={k.sourceNotes} value={kyc.sourceNotes} />
              <Detail label={k.notes} value={kyc.notes} />
            </dl>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{k.checks}</h2>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 p-5 sm:p-6">
              <Badge tone={kyc.sanctionsChecked ? "success" : "danger"} dot>
                {k.sanctionsChecked}
              </Badge>
              <Badge tone={kyc.pepStatus ? "warning" : "neutral"} dot>
                {k.pepStatus}
              </Badge>
            </div>
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{k.purchaseHistory}</h2>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {k.purchases}: {purchases.length}
                </p>
              </div>
              {canCreatePurchase && kyc.status === "VERIFIED" ? (
                <Link
                  href={`/gold/purchases/new?kyc=${kyc.id}`}
                  className="print-hidden text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                >
                  {p.new}
                </Link>
              ) : null}
            </div>
            {purchases.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{k.noPurchases}</p>
            ) : (
              <ul className="divide-y divide-line">
                {purchases.map((purchase) => (
                  <li
                    key={purchase.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-6"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/gold/purchases/${purchase.id}`}
                        className="font-mono text-[12px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {purchase.seq
                          ? purchaseNumber(purchase.seq, new Date(purchase.purchaseDate))
                          : "—"}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {formatDay(purchase.purchaseDate, localeKey)} ·{" "}
                        {formatGrams(purchase.fineWeight, localeKey)} g · {formatTzs(purchase.netPayable)}
                      </p>
                    </div>
                    <StatusBadge
                      status={goldStatusKey(purchase.status)}
                      label={p.statuses[purchase.status as keyof typeof p.statuses] ?? purchase.status}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className={`card ${isPending ? "print-hidden" : ""}`}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{k.reviewTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{k.reviewBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{k.selfReview}</FormAlert>
                ) : canDecide ? (
                  <KycDecision
                    t={t}
                    kycId={kyc.id}
                    onDecided={(decision) => {
                      setToast(
                        decision === "verify" ? k.savedVerified : k.savedRejected,
                      );
                      void (async () => {
                        const name = await bridgeFullName();
                        if (name) {
                          setKyc((current) => ({ ...current, reviewedByName: name }));
                        }
                        setVersion((value) => value + 1);
                      })();
                    }}
                  />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={k.status}
                    value={
                      <StatusBadge
                        status={goldStatusKey(kyc.status)}
                        label={k.statuses[kyc.status as keyof typeof k.statuses] ?? kyc.status}
                      />
                    }
                  />
                  <Detail label={k.reviewedBy} value={kyc.reviewedByName} />
                  <Detail
                    label={k.reviewedOn}
                    value={kyc.reviewedAt ? formatDayTime(kyc.reviewedAt, localeKey) : null}
                  />
                  <Detail label={k.reviewNote} value={kyc.reviewNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card card-pad">
            <dl className="space-y-3">
              <Detail label={k.createdBy} value={kyc.createdByName} />
              <Detail label={k.status} value={formatDayTime(kyc.createdAt, localeKey)} />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

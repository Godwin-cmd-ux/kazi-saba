import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ShieldCheck, UserCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { KycDecision } from "@/components/gold/kyc-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatGrams, goldStatusKey, kycNumber, purchaseNumber } from "@/lib/gold/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.kyc.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function KycDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; print?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["gold.kyc.view"]);

  const kyc = await prisma.sellerKyc.findUnique({
    where: { id },
    include: {
      createdBy: { select: { fullName: true } },
      reviewedBy: { select: { fullName: true } },
      purchases: {
        include: { createdBy: { select: { fullName: true } } },
        orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
        take: 10,
      },
    },
  });
  if (!kyc) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const k = t.gold.kyc;
  const p = t.gold.purchases;
  const savedMessage =
    query.saved === "created"
      ? k.created
      : query.saved === "verified"
        ? k.savedVerified
        : query.saved === "rejected"
          ? k.savedRejected
          : null;
  const isPending = kyc.status === "PENDING";
  const isCreator = kyc.createdById === user.id;
  const canVerify = isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "gold.kyc.verify");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        printTitle={`${k.title}: ${kyc.legalName}`}
        printLabel={t.common.print}
        printPeriod={kycNumber(kyc.seq)}
        printFilters={[k.statuses[kyc.status]]}
        eyebrow={t.gold.eyebrow}
        title={kyc.legalName}
        description={kycNumber(kyc.seq)}
        backHref="/gold/kyc"
        backLabel={k.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.gold.sellerTypes[kyc.sellerType]}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{kycNumber(kyc.seq)}</p>
              </div>
              <StatusBadge status={goldStatusKey(kyc.status)} label={k.statuses[kyc.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={k.idType} value={t.gold.idTypes[kyc.idType]} />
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
                    tone={kyc.riskRating === "HIGH" ? "danger" : kyc.riskRating === "MEDIUM" ? "warning" : "success"}
                  >
                    {t.gold.riskRatings[kyc.riskRating]}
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
                  {k.purchases}: {kyc.purchases.length}
                </p>
              </div>
              {canDo(user, "gold.purchases.create") && kyc.status === "VERIFIED" ? (
                <Link
                  href={`/gold/purchases/new?kyc=${kyc.id}`}
                  className="print-hidden text-[12.5px] font-semibold text-orange-700 underline-offset-4 hover:underline"
                >
                  {p.new}
                </Link>
              ) : null}
            </div>
            {kyc.purchases.length === 0 ? (
              <p className="px-5 py-8 text-center text-[12.5px] text-muted">{k.noPurchases}</p>
            ) : (
              <ul className="divide-y divide-line">
                {kyc.purchases.map((purchase) => (
                  <li key={purchase.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-6">
                    <div className="min-w-0">
                      <Link
                        href={`/gold/purchases/${purchase.id}`}
                        className="font-mono text-[12px] font-semibold text-navy hover:text-orange-700 hover:underline"
                      >
                        {purchaseNumber(purchase.seq, purchase.purchaseDate)}
                      </Link>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {formatDay(purchase.purchaseDate, localeKey)} · {formatGrams(purchase.fineWeight, localeKey)} g ·{" "}
                        {formatTzs(purchase.netPayable)}
                      </p>
                    </div>
                    <StatusBadge status={goldStatusKey(purchase.status)} label={p.statuses[purchase.status]} />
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
                ) : canVerify ? (
                  <KycDecision t={t} kycId={kyc.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={k.status}
                    value={<StatusBadge status={goldStatusKey(kyc.status)} label={k.statuses[kyc.status]} />}
                  />
                  <Detail label={k.reviewedBy} value={kyc.reviewedBy?.fullName} />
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
              <Detail label={k.createdBy} value={kyc.createdBy.fullName} />
              <Detail label={k.status} value={formatDayTime(kyc.createdAt, localeKey)} />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

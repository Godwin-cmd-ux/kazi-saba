import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, PackageCheck, Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { PurchaseDecision } from "@/components/gold/purchase-decision";
import { PurchaseCustodyForm } from "@/components/gold/purchase-custody-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatGrams, formatPurity, goldStatusKey, kycNumber, lotNumber, purchaseNumber } from "@/lib/gold/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.purchases.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function PurchaseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, { id }, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    params,
    searchParams,
  ]);
  assertPageAccess(user, ["gold.purchases.view"]);

  const purchase = await prisma.goldPurchase.findUnique({
    where: { id },
    include: {
      kyc: { select: { id: true, seq: true, legalName: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      receivedBy: { select: { fullName: true } },
      custodyLocation: { select: { name: true, code: true } },
      lot: { select: { seq: true, receivedAt: true } },
    },
  });
  if (!purchase) notFound();

  const p = t.gold.purchases;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created"
      ? p.created
      : query.saved === "approved"
        ? p.savedApproved
        : query.saved === "rejected"
          ? p.savedRejected
          : query.saved === "received"
            ? p.savedReceived
            : null;

  const isPending = purchase.status === "SUBMITTED";
  const isCreator = purchase.createdById === user.id;
  const canDecide = isPending && !isCreator && canDo(user, "gold.purchases.approve");
  const canReceive = purchase.status === "APPROVED" && canDo(user, "gold.purchases.receive");
  const locations = canReceive
    ? await prisma.location.findMany({
        where: { department: { code: "GOLD" } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      })
    : [];

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={purchaseNumber(purchase.seq, purchase.purchaseDate)}
        description={purchase.kyc.legalName}
        backHref="/gold/purchases"
        backLabel={p.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{p.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {purchaseNumber(purchase.seq, purchase.purchaseDate)}
                </p>
              </div>
              <StatusBadge status={goldStatusKey(purchase.status)} label={p.statuses[purchase.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={p.seller}
                value={
                  <Link
                    href={`/gold/kyc/${purchase.kyc.id}`}
                    className="text-navy hover:text-orange-700 hover:underline"
                  >
                    {purchase.kyc.legalName}
                    <span className="ml-1.5 font-mono text-[10.5px] text-muted">
                      {kycNumber(purchase.kyc.seq)}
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
              <Detail label={p.netPayable} value={<span className="text-orange-700">{formatTzs(purchase.netPayable)}</span>} />
              <Detail label={p.paymentMethod} value={t.gold.paymentMethods[purchase.paymentMethod]} />
              <Detail label={p.paymentReference} value={purchase.paymentReference} />
              <Detail label={p.createdBy} value={purchase.createdBy.fullName} />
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
                <Detail label={p.custodyLocation} value={purchase.custodyLocation?.name} />
                <Detail label={t.gold.inventory.lotNumber} value={purchase.lot ? lotNumber(purchase.lot.seq) : null} />
                <Detail label={p.receivedBy} value={purchase.receivedBy?.fullName} />
                <Detail
                  label={p.approvedOn}
                  value={purchase.receivedAt ? formatDayTime(purchase.receivedAt, localeKey) : null}
                />
                <Detail label={p.custodyNote} value={purchase.custodyNote} />
              </dl>
            ) : purchase.status === "APPROVED" ? (
              <div className="p-5 sm:p-6">
                {canReceive ? (
                  <PurchaseCustodyForm
                    t={t}
                    purchaseId={purchase.id}
                    locations={locations.map((location) => ({
                      id: location.id,
                      label: `${location.name} (${location.code})`,
                    }))}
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
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{p.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{p.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{p.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <PurchaseDecision t={t} purchaseId={purchase.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={p.status}
                    value={<StatusBadge status={goldStatusKey(purchase.status)} label={p.statuses[purchase.status]} />}
                  />
                  <Detail label={p.approvedBy} value={purchase.approvedBy?.fullName} />
                  <Detail
                    label={p.approvedOn}
                    value={purchase.approvedAt ? formatDayTime(purchase.approvedAt, localeKey) : null}
                  />
                  <Detail label={p.rejectionNote} value={purchase.rejectionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card card-pad">
            <dl className="space-y-3">
              <Detail label={p.netPayable} value={<span className="text-[15px] font-bold text-navy">{formatTzs(purchase.netPayable)}</span>} />
              <Detail label={p.paymentMethod} value={t.gold.paymentMethods[purchase.paymentMethod]} />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { SaleDecision } from "@/components/gold/sale-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import { formatGrams, formatPurity, goldStatusKey, saleNumber } from "@/lib/gold/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.sales.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function SaleDetailPage({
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
  assertPageAccess(user, ["gold.sales.view"]);

  const sale = await prisma.goldSale.findUnique({
    where: { id },
    include: {
      location: { select: { name: true, code: true } },
      createdBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
    },
  });
  if (!sale) notFound();

  const s = t.gold.sales;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created" ? s.created : query.saved === "approved" ? s.savedApproved : query.saved === "rejected" ? s.savedRejected : null;
  const isPending = sale.status === "SUBMITTED";
  const isCreator = sale.createdById === user.id;
  const canDecide = isPending && !isCreator && canDo(user, "gold.sales.approve");

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <PageHeader
        eyebrow={t.gold.eyebrow}
        title={saleNumber(sale.seq, sale.saleDate)}
        description={sale.buyerName}
        backHref="/gold/sales"
        backLabel={s.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{s.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">{saleNumber(sale.seq, sale.saleDate)}</p>
              </div>
              <StatusBadge status={goldStatusKey(sale.status)} label={s.statuses[sale.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={s.buyer} value={sale.buyerName} />
              <Detail label={s.buyerContact} value={sale.buyerContact} />
              <Detail label={s.date} value={formatDay(sale.saleDate, localeKey)} />
              <Detail label={s.location} value={`${sale.location.name} (${sale.location.code})`} />
              <Detail label={s.grossWeight} value={`${formatGrams(sale.grossWeight, localeKey)} g`} />
              <Detail label={s.purity} value={formatPurity(sale.purity, localeKey)} />
              <Detail label={s.fineWeight} value={`${formatGrams(sale.fineWeight, localeKey)} g`} />
              <Detail label={s.unitPrice} value={formatTzs(sale.unitPriceTzs)} />
              <Detail label={s.total} value={<span className="text-orange-700">{formatTzs(sale.totalTzs)}</span>} />
              <Detail label={s.paymentMethod} value={t.gold.paymentMethods[sale.paymentMethod]} />
              <Detail label={s.paymentReference} value={sale.paymentReference} />
              <Detail label={s.createdBy} value={sale.createdBy.fullName} />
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
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{s.approveTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{s.approveBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{s.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <SaleDecision t={t} saleId={sale.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={s.status}
                    value={<StatusBadge status={goldStatusKey(sale.status)} label={s.statuses[sale.status]} />}
                  />
                  <Detail label={s.approvedBy} value={sale.approvedBy?.fullName} />
                  <Detail
                    label={s.approvedOn}
                    value={sale.approvedAt ? formatDayTime(sale.approvedAt, localeKey) : null}
                  />
                  <Detail label={s.rejectionNote} value={sale.rejectionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card card-pad">
            <Detail label={s.total} value={<span className="text-[15px] font-bold text-navy">{formatTzs(sale.totalTzs)}</span>} />
          </section>
        </aside>
      </div>
    </div>
  );
}

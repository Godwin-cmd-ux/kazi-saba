import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Layers, ShieldCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { AdjustmentDecision } from "@/components/chemicals/adjustment-decision";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { batchBalance } from "@/lib/chemicals/ledger";
import { adjustmentNumber, chemicalStatusKey, formatQty } from "@/lib/chemicals/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.chemicals.adjustments.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function AdjustmentDetailPage({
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
  assertPageAccess(user, ["chemical.adjustments.view"]);

  const adjustment = await prisma.chemicalAdjustment.findUnique({
    where: { id },
    include: {
      batch: {
        include: {
          chemical: { select: { code: true, name: true, baseUnit: true } },
          location: { select: { name: true } },
        },
      },
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
    },
  });
  if (!adjustment) notFound();

  const balance = await batchBalance(prisma, adjustment.batchId);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const unit = t.chemicals.units[adjustment.batch.chemical.baseUnit];
  const savedMessage =
    query.saved === "created"
      ? t.chemicals.adjustments.created
      : query.saved === "approved"
        ? t.chemicals.adjustments.approved
        : query.saved === "rejected"
          ? t.chemicals.adjustments.rejected
          : null;
  const isPending = adjustment.status === "PENDING";
  const isRequester = adjustment.requestedById === user.id;
  const canDecide = isPending && (!isRequester || canBypassMakerChecker(user)) && canDo(user, "chemical.adjustments.approve");

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <ReportPageHeader
        printTitle={`${t.chemicals.adjustments.number}: ${adjustmentNumber(adjustment.seq, adjustment.adjustmentDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(adjustment.adjustmentDate, localeKey)}
        printFilters={[adjustment.batch.chemical.name, t.chemicals.adjustments.statuses[adjustment.status]]}
        eyebrow={t.chemicals.eyebrow}
        title={adjustment.batch.chemical.name}
        description={`${adjustmentNumber(adjustment.seq, adjustment.adjustmentDate)} · ${formatDay(adjustment.adjustmentDate, localeKey)}`}
        backHref="/chemicals/adjustments"
        backLabel={t.chemicals.adjustments.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{t.chemicals.adjustments.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {adjustmentNumber(adjustment.seq, adjustment.adjustmentDate)}
                </p>
              </div>
              <StatusBadge
                status={chemicalStatusKey(adjustment.status)}
                label={t.chemicals.adjustments.statuses[adjustment.status]}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={t.chemicals.adjustments.date} value={formatDay(adjustment.adjustmentDate, localeKey)} />
              <Detail
                label={t.chemicals.adjustments.batch}
                value={
                  <Link
                    href={`/chemicals/batches/${adjustment.batch.id}`}
                    className="font-mono hover:text-orange-700 hover:underline"
                  >
                    {adjustment.batch.batchNumber}
                  </Link>
                }
              />
              <Detail label={t.chemicals.stock.location} value={adjustment.batch.location.name} />
              <Detail label={t.chemicals.movements.chemical} value={`${adjustment.batch.chemical.code} · ${adjustment.batch.chemical.name}`} />
              <Detail
                label={t.chemicals.adjustments.type}
                value={
                  <Badge tone={adjustment.type === "POSITIVE" ? "success" : "danger"}>
                    {t.chemicals.adjustments.types[adjustment.type]}
                  </Badge>
                }
              />
              <Detail
                label={t.chemicals.adjustments.quantity}
                value={`${formatQty(adjustment.quantity, localeKey)} ${unit}`}
              />
              <Detail
                label={t.chemicals.batches.balance}
                value={`${formatQty(balance, localeKey)} ${unit}`}
              />
              <Detail label={t.chemicals.receipts.createdBy} value={adjustment.requestedBy.fullName} />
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
                  <AdjustmentDecision t={t} adjustmentId={adjustment.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.chemicals.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail label={t.chemicals.adjustments.decidedBy} value={adjustment.decidedBy?.fullName} />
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

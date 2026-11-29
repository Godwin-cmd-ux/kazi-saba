import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRightLeft, PackageCheck } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { TransferReceiveForm } from "@/components/gold/transfer-receive-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime } from "@/lib/hr/format";
import { formatGrams, formatPurity, goldStatusKey, transferNumber } from "@/lib/gold/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.gold.transfers.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function TransferDetailPage({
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
  assertPageAccess(user, ["gold.transfers.view"]);

  const transfer = await prisma.goldTransfer.findUnique({
    where: { id },
    include: {
      fromLocation: { select: { name: true, code: true } },
      toLocation: { select: { name: true, code: true } },
      createdBy: { select: { fullName: true } },
      receivedBy: { select: { fullName: true } },
    },
  });
  if (!transfer) notFound();

  const tr = t.gold.transfers;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const savedMessage =
    query.saved === "created" ? tr.created : query.saved === "received" ? tr.savedReceived : null;
  const isInTransit = transfer.status === "IN_TRANSIT";
  const isCreator = transfer.createdById === user.id;
  const canReceive = isInTransit && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "gold.transfers.receive");

  return (
    <div className="mx-auto max-w-[1000px] space-y-5">
      <ReportPageHeader
        printTitle={`${tr.number}: ${transferNumber(transfer.seq, transfer.transferDate)}`}
        printLabel={t.common.print}
        printPeriod={formatDay(transfer.transferDate, localeKey)}
        printFilters={[tr.statuses[transfer.status]]}
        eyebrow={t.gold.eyebrow}
        title={transferNumber(transfer.seq, transfer.transferDate)}
        description={`${transfer.fromLocation.name} → ${transfer.toLocation.name}`}
        backHref="/gold/transfers"
        backLabel={tr.backToList}
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{tr.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {transferNumber(transfer.seq, transfer.transferDate)}
                </p>
              </div>
              <StatusBadge status={goldStatusKey(transfer.status)} label={tr.statuses[transfer.status]} />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail label={tr.date} value={formatDay(transfer.transferDate, localeKey)} />
              <Detail label={tr.from} value={`${transfer.fromLocation.name} (${transfer.fromLocation.code})`} />
              <Detail label={tr.to} value={`${transfer.toLocation.name} (${transfer.toLocation.code})`} />
              <Detail label={tr.grossWeight} value={`${formatGrams(transfer.grossWeight, localeKey)} g`} />
              <Detail label={tr.purity} value={formatPurity(transfer.purity, localeKey)} />
              <Detail label={tr.fineWeight} value={`${formatGrams(transfer.fineWeight, localeKey)} g`} />
              <Detail label={tr.createdBy} value={transfer.createdBy.fullName} />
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
                  <TransferReceiveForm t={t} transferId={transfer.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.gold.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                  <Detail label={t.gold.purchases.receivedBy} value={transfer.receivedBy?.fullName} />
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

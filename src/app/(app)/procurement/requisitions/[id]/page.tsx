import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ClipboardCheck, FileText, ShoppingCart } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FormAlert } from "@/components/ui/alert";
import { FlashToast } from "@/components/ui/flash-toast";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { RequisitionDecision } from "@/components/procurement/requisition-decision";
import { RfqCreateForm } from "@/components/procurement/rfq-create-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canBypassMakerChecker, canDo } from "@/lib/hr/access";
import { formatDay, formatDayTime, formatTzs } from "@/lib/hr/format";
import {
  procurementStatusKey,
  purchaseOrderNumber,
  requisitionNumber,
  rfqNumber,
} from "@/lib/procurement/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.procurement.requisitions.title };
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function RequisitionDetailPage({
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
  assertPageAccess(user, ["procurement.requisitions.view"]);

  const requisition = await prisma.requisition.findUnique({
    where: { id },
    include: {
      department: { select: { name: true, nameSw: true } },
      createdBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      lines: { orderBy: { sortOrder: "asc" } },
      rfq: { select: { id: true, seq: true, issuedAt: true, status: true } },
      purchaseOrder: { select: { id: true, seq: true, orderDate: true, status: true } },
    },
  });
  if (!requisition) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const r = t.procurement.requisitions;
  const savedMessage =
    query.saved === "created"
      ? r.created
      : query.saved === "approved"
        ? r.savedApproved
        : query.saved === "rejected"
          ? r.savedRejected
          : null;
  const isPending = requisition.status === "SUBMITTED";
  const isCreator = requisition.createdById === user.id;
  const canDecide = isPending && (!isCreator || canBypassMakerChecker(user)) && canDo(user, "procurement.requisitions.approve");

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={`${r.title}: ${requisition.purpose}`}
        period={formatDay(requisition.requestDate, localeKey)}
        filters={[requisitionNumber(requisition.seq, requisition.requestDate), r.statuses[requisition.status]]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.procurement.eyebrow}
          title={requisition.purpose}
          description={`${requisitionNumber(requisition.seq, requisition.requestDate)} · ${formatDay(requisition.requestDate, localeKey)}`}
          backHref="/procurement/requisitions"
          backLabel={r.backToList}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {savedMessage ? <div className="print-hidden"><FlashToast>{savedMessage}</FlashToast></div> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="section-title">{r.number}</h2>
                <p className="mt-0.5 font-mono text-[11.5px] text-muted">
                  {requisitionNumber(requisition.seq, requisition.requestDate)}
                </p>
              </div>
              <StatusBadge
                status={procurementStatusKey(requisition.status)}
                label={r.statuses[requisition.status]}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
              <Detail
                label={r.department}
                value={
                  requisition.department
                    ? locale === "sw"
                      ? requisition.department.nameSw
                      : requisition.department.name
                    : null
                }
              />
              <Detail label={r.priority} value={r.priorities[requisition.priority as "NORMAL" | "URGENT"]} />
              <Detail label={r.neededBy} value={requisition.neededBy ? formatDay(requisition.neededBy, localeKey) : null} />
              <Detail label={r.createdBy} value={requisition.createdBy.fullName} />
              <Detail label={r.estimatedTotal} value={formatTzs(requisition.estimatedTotal)} />
              <Detail label={r.notes} value={requisition.notes} />
              <Detail label={r.justification} value={requisition.justification} />
            </dl>
          </section>

          <section className="card overflow-hidden">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{r.lines}</h2>
            </div>
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>{r.lineDescription}</Th>
                  <Th align="right">{r.lineQuantity}</Th>
                  <Th>{r.lineUnit}</Th>
                  <Th align="right">{r.lineUnitPrice}</Th>
                  <Th align="right">{r.lineTotal}</Th>
                </tr>
              </thead>
              <tbody>
                {requisition.lines.map((line) => (
                  <Tr key={line.id}>
                    <Td className="font-semibold text-navy">{line.description}</Td>
                    <Td align="right" className="text-muted">
                      {Number(line.quantity.toString())}
                    </Td>
                    <Td className="text-muted">{line.unit ?? "—"}</Td>
                    <Td align="right" className="whitespace-nowrap text-muted">
                      {formatTzs(line.estimatedUnitPrice)}
                    </Td>
                    <Td align="right" className="whitespace-nowrap font-semibold text-navy">
                      {formatTzs(line.lineTotal)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 sm:px-6">
              <span className="text-[12px] font-medium text-muted">{r.totalEstimate}</span>
              <span className="text-[14px] font-semibold text-navy">{formatTzs(requisition.estimatedTotal)}</span>
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className={isPending ? "card print-hidden" : "card"}>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-orange-600" aria-hidden />
                <h2 className="section-title">{r.decisionTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.decisionBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {isPending ? (
                isCreator ? (
                  <FormAlert tone="error">{r.selfApprove}</FormAlert>
                ) : canDecide ? (
                  <RequisitionDecision t={t} requisitionId={requisition.id} />
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <dl className="grid gap-4">
                  <Detail
                    label={r.status}
                    value={
                      <StatusBadge
                        status={procurementStatusKey(requisition.status)}
                        label={r.statuses[requisition.status]}
                      />
                    }
                  />
                  <Detail label={r.decidedBy} value={requisition.decidedBy?.fullName} />
                  <Detail
                    label={r.decidedOn}
                    value={requisition.decidedAt ? formatDayTime(requisition.decidedAt, localeKey) : null}
                  />
                  <Detail label={r.decisionNote} value={requisition.decisionNote} />
                </dl>
              )}
            </div>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-navy" aria-hidden />
                <h2 className="section-title">{r.sourcingTitle}</h2>
              </div>
              <p className="mt-1 text-[12px] leading-5 text-muted">{r.sourcingBody}</p>
            </div>
            <div className="space-y-3 p-5">
              {requisition.status === "APPROVED" ? (
                requisition.rfq ? (
                  <Link
                    href={`/procurement/rfqs/${requisition.rfq.id}`}
                    className="block rounded-lg border border-line bg-canvas/60 px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                  >
                    {r.rfqOpen} · {rfqNumber(requisition.rfq.seq, requisition.rfq.issuedAt)}
                  </Link>
                ) : canDo(user, "procurement.rfq.create") ? (
                  <div className="print-hidden">
                    <RfqCreateForm t={t} requisitionId={requisition.id} />
                  </div>
                ) : (
                  <p className="text-[12.5px] text-muted">{t.procurement.validation.notAllowed}</p>
                )
              ) : (
                <p className="text-[12.5px] text-muted">{r.awaitingApproval}</p>
              )}

              {requisition.purchaseOrder ? (
                <Link
                  href={`/procurement/purchase-orders/${requisition.purchaseOrder.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px] font-semibold text-navy hover:border-orange-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShoppingCart className="h-3.5 w-3.5" aria-hidden />
                    {t.procurement.purchaseOrders.title}
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    {purchaseOrderNumber(requisition.purchaseOrder.seq, requisition.purchaseOrder.orderDate)}
                  </span>
                </Link>
              ) : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

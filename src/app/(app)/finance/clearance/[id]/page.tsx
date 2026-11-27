import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardCheck, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { ClearanceDecisionForm } from "@/components/finance/clearance-decision-form";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { buttonClasses } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDayTime, formatTzs } from "@/lib/hr/format";
import { canDecideClearance, clearanceSourceHref, clearanceStatusKey } from "@/lib/finance/clearance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.clearance.title };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt><dd className="mt-1 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd></div>;
}

export default async function FinanceClearanceDetailPage({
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
  assertDepartmentAccess(user, "finance");
  assertPageAccess(user, ["finance.clearance.view"]);
  const x = t.finance.clearance;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const clearance = await prisma.financeClearance.findUnique({
    where: { id },
    include: {
      requestedBy: { select: { fullName: true } },
      decidedBy: { select: { fullName: true } },
      events: { orderBy: { createdAt: "asc" }, include: { actor: { select: { fullName: true } } } },
    },
  });
  if (!clearance) notFound();

  async function renderClearance(row: NonNullable<typeof clearance>) {
    const sourceLabel = x.sources[row.sourceType as keyof typeof x.sources] ?? row.sourceType;
    let sourceHref = clearanceSourceHref(row.sourceType, row.sourceId);
    if (row.sourceType === "sale_payment") {
      const payment = await prisma.salePayment.findUnique({ where: { id: row.sourceId }, select: { saleId: true } });
      if (payment) sourceHref = `/finance/sales/${payment.saleId}`;
    }
    const canDecide = row.status === "PENDING" && canDo(user, "finance.clearance.act") && canDecideClearance(user, row.requestedById);
    const savedMessage = query.saved === "cleared" ? x.statuses.CLEARED : query.saved === "rejected" ? x.statuses.REJECTED : undefined;

    return (
      <div className="mx-auto max-w-[1200px] space-y-5">
        <ReportPrintHeader title={x.title} filters={[`FC-${String(row.seq).padStart(5, "0")}`, sourceLabel, row.departmentCode]} />
        <div className="print-hidden">
          <PageHeader
            eyebrow={t.finance.eyebrow}
            title={`${x.number} FC-${String(row.seq).padStart(5, "0")}`}
            description={row.description}
            backHref="/finance/clearance"
            backLabel={x.title}
            actions={<><PrintReportButton label={t.common.print} /><StatusBadge status={clearanceStatusKey(row.status)} label={x.statuses[row.status]} /></>}
          />
        </div>
        {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="section-title">{t.finance.common.details}</h2></div>
              <dl className="grid gap-x-6 gap-y-5 p-5 sm:grid-cols-2 sm:p-6">
                <Detail label={x.source} value={sourceLabel} />
                <Detail label={x.department} value={row.departmentCode} />
                <Detail label={x.amount} value={<span className="text-[16px] font-bold text-navy">{formatTzs(row.amount)}</span>} />
                <Detail label={x.status} value={x.statuses[row.status]} />
                <Detail label={x.requestedBy} value={row.requestedBy.fullName} />
                <Detail label={x.requestedAt} value={formatDayTime(row.requestedAt, localeKey)} />
                {row.decidedBy ? <Detail label={x.decidedBy} value={row.decidedBy.fullName} /> : null}
                {row.decidedAt ? <Detail label={x.decidedAt} value={formatDayTime(row.decidedAt, localeKey)} /> : null}
                <div className="sm:col-span-2"><Detail label={x.description} value={row.description} /></div>
                {row.decisionNote ? <div className="sm:col-span-2"><Detail label={x.decisionNote} value={row.decisionNote} /></div> : null}
              </dl>
            </section>

            <section className="card">
              <div className="border-b border-line px-5 py-4 sm:px-6"><h2 className="section-title">{x.history}</h2></div>
              <ol className="divide-y divide-line px-5 sm:px-6">
                {row.events.map((event) => (
                  <li key={event.id} className="flex gap-3 py-4">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy-300" aria-hidden />
                    <div className="min-w-0"><p className="text-[12.5px] font-semibold text-ink">{event.action.replaceAll("_", " ")}</p><p className="mt-0.5 text-[11.5px] text-muted">{event.actor.fullName} · {formatDayTime(event.createdAt, localeKey)}</p>{event.note ? <p className="mt-1 whitespace-pre-line text-[12px] text-ink">{event.note}</p> : null}</div>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <aside className="print-hidden space-y-5">
            {sourceHref ? <Link href={sourceHref} className={`${buttonClasses({ variant: "secondary" })} w-full`}><ArrowLeft className="h-4 w-4" aria-hidden />{x.openSource}</Link> : null}
            <section className="card">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4"><ShieldCheck className="h-4 w-4 text-navy" aria-hidden /><h2 className="section-title">{t.finance.common.actions}</h2></div>
              <div className="p-5">
                {canDecide ? <ClearanceDecisionForm t={t} clearanceId={row.id} /> : row.status === "PENDING" ? (
                  <div className="space-y-3"><ClipboardCheck className="h-7 w-7 text-warning" aria-hidden /><p className="text-[12.5px] leading-5 text-muted">{row.requestedById === user.id ? x.selfDecision : x.pending}</p></div>
                ) : <p className="text-[12.5px] text-muted">{x.statuses[row.status]}</p>}
              </div>
            </section>
          </aside>
        </div>
      </div>
    );
  }

  return renderClearance(clearance);
}

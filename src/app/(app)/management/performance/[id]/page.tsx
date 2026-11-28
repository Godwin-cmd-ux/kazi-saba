import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileText, Pencil } from "lucide-react";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { PerformanceReviewForm } from "@/components/hr/performance-review";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertDepartmentAccess, assertPageAccess, canDo } from "@/lib/hr/access";
import {
  documentNumber,
  employeeNumber,
  formatDay,
  formatDayTime,
  hrStatusKey,
  reportNumber,
} from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.performance.title };
}

export default async function PerformanceReportPage({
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
  assertDepartmentAccess(user, "management");
  assertPageAccess(user, ["management.performance.view"]);

  const report = await prisma.dailyPerformanceReport.findUnique({
    where: { id },
    include: {
      department: true,
      submittedBy: { select: { id: true, fullName: true } },
      reviewedBy: { select: { id: true, fullName: true } },
      employee: { select: { id: true, fullName: true, seq: true } },
      reviewEvents: {
        orderBy: { createdAt: "asc" },
        include: { actor: { select: { fullName: true } } },
      },
      documents: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!report) notFound();

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const isOwner = report.submittedById === user.id;

  const allowed = {
    review: report.status === "SUBMITTED" && !isOwner && canDo(user, "management.performance.review"),
    return: report.status === "SUBMITTED" && !isOwner && canDo(user, "management.performance.review"),
  };
  const canReview = allowed.review || allowed.return;

  const savedMessage =
    query.saved === "draft"
      ? t.management.performance.draftSaved
      : query.saved === "submit"
        ? t.management.performance.submittedConfirm
        : query.saved === "review"
          ? t.management.saved
          : null;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={reportNumber(report.seq, report.reportDate)}
        title={`${t.management.performance.title} · ${formatDay(report.reportDate, localeKey)}`}
        printTitle={t.management.performance.title}
        printLabel={t.common.print}
        printPeriod={`${reportNumber(report.seq, report.reportDate)} · ${formatDay(report.reportDate, localeKey)}`}
        printFilters={[
          `${t.management.performance.department}: ${locale === "sw" ? report.department.nameSw : report.department.name}`,
          `${t.management.fields.status}: ${t.management.performance.statuses[report.status]}`,
        ]}
        description={locale === "sw" ? report.department.nameSw : report.department.name}
        backHref="/management/performance"
        backLabel={t.management.performance.back}
        actions={
          <>
            <StatusBadge status={hrStatusKey(report.status)} label={t.management.performance.statuses[report.status]} />
            {(report.status === "DRAFT" || report.status === "RETURNED") && isOwner && canDo(user, "management.performance.submit") ? (
              <Link
                href={`/management/performance/${report.id}/edit`}
                className={buttonClasses({ variant: "navy" })}
              >
                <Pencil className="h-4 w-4" aria-hidden />
                {report.status === "RETURNED" ? t.management.performance.resubmit : t.management.performance.editDraft}
              </Link>
            ) : null}
          </>
        }
      />

      {savedMessage ? <FlashToast>{savedMessage}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.management.performance.workCompleted}</h2>
            </div>
            <div className="space-y-4 p-5 sm:p-6">
              <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink">{report.workCompleted}</p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg bg-canvas/70 p-3.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    {t.management.performance.activities}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.activities || "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-canvas/70 p-3.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    {t.management.performance.achievements}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.achievements || "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-canvas/70 p-3.5 sm:col-span-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    {t.management.performance.challenges}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.challenges || "—"}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {canReview ? (
            <section className="print-hidden card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{t.management.performance.reviewTitle}</h2>
              </div>
              <div className="p-5 sm:p-6">
                <PerformanceReviewForm
                  t={t}
                  reportId={report.id}
                  allowed={allowed}
                  defaultComment={report.managementComment ?? ""}
                />
              </div>
            </section>
          ) : isOwner && report.status !== "DRAFT" ? (
            <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3 text-[12.5px] text-muted">
              {t.management.performance.cannotReviewOwn}
            </div>
          ) : report.status === "DRAFT" ? (
            <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3 text-[12.5px] text-muted">
              {t.management.performance.notSubmitted}
            </div>
          ) : null}

          {report.managementComment ? (
            <section className="card card-pad">
              <h2 className="section-title">{t.management.performance.managementComment}</h2>
              <p className="mt-2 whitespace-pre-wrap text-[13px] leading-6 text-ink">{report.managementComment}</p>
              <p className="mt-2 text-[11px] text-muted">
                {report.reviewedBy?.fullName ?? "—"}
                {report.reviewedAt ? ` · ${formatDayTime(report.reviewedAt, localeKey)}` : ""}
              </p>
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.management.performance.timeline}</h2>
            </div>
            <ol className="relative space-y-4 px-5 py-5">
              <li className="relative border-l border-line pl-4">
                <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-navy" aria-hidden />
                <p className="text-[12.5px] font-semibold text-navy">{t.management.performance.statuses.DRAFT}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {report.submittedBy?.fullName ?? "—"} · {formatDayTime(report.createdAt, localeKey)}
                </p>
              </li>
              {report.reviewEvents.map((event) => (
                <li key={event.id} className="relative border-l border-line pl-4">
                  <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-orange-600" aria-hidden />
                  <p className="text-[12.5px] font-semibold text-navy">
                    {event.action === "RESUBMITTED"
                      ? t.management.performance.resubmit
                      : t.management.performance.statuses[event.action]}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {event.actor.fullName} · {formatDayTime(event.createdAt, localeKey)}
                  </p>
                  {event.comment ? (
                    <p className="mt-1.5 whitespace-pre-wrap rounded-lg bg-canvas/70 px-3 py-2 text-[11.5px] leading-5 text-ink">
                      {event.comment}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.management.performance.documents}</h2>
            </div>
            {report.documents.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">{t.management.performance.noDocuments}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {report.documents.map((document) => (
                  <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate print:overflow-visible print:whitespace-normal print:break-words print:text-clip text-[12.5px] font-medium text-ink">
                          {document.title ?? document.fileName}
                        </p>
                        <p className="text-[10.5px] text-muted">
                          {documentNumber(document.seq)} · {formatDay(document.createdAt, localeKey)}
                        </p>
                      </div>
                    </div>
                    <a
                      href={`/api/hr/documents/${document.id}`}
                      className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden />
                      {t.common.download}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card card-pad">
            <dl className="space-y-2.5 text-[12px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.leave.employee}</dt>
                <dd className="text-right font-medium text-ink">
                  {report.employee ? `${report.employee.fullName} · ${employeeNumber(report.employee.seq)}` : t.management.performance.legacyReport}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.performance.submittedBy}</dt>
                <dd className="text-right font-medium text-ink">{report.submittedBy?.fullName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.performance.submittedAt}</dt>
                <dd className="text-right font-medium text-ink">
                  {report.submittedAt ? formatDayTime(report.submittedAt, localeKey) : "—"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.performance.reviewedBy}</dt>
                <dd className="text-right font-medium text-ink">{report.reviewedBy?.fullName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.management.performance.reviewedAt}</dt>
                <dd className="text-right font-medium text-ink">
                  {report.reviewedAt ? formatDayTime(report.reviewedAt, localeKey) : "—"}
                </dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, Pencil } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { ReportPageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { FlashToast } from "@/components/ui/flash-toast";
import { PerformanceReviewForm } from "@/components/hr/performance-review";
import { buttonClasses } from "@/components/ui/button";
import {
  documentNumber,
  employeeNumber,
  formatDay,
  formatDayTime,
  hrStatusKey,
  reportNumber,
} from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

export type PerformanceReportDetail = {
  id: string;
  seq: number | null;
  reportDate: string;
  employeeId: string | null;
  employeeName: string | null;
  employeeSeq: number | null;
  departmentName: string;
  departmentNameSw: string;
  workCompleted: string;
  activities: string | null;
  achievements: string | null;
  challenges: string | null;
  status: string;
  managementComment: string | null;
  submittedById: string | null;
  submittedByName: string | null;
  submittedAt: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type PerformanceReviewEventRow = {
  id: string;
  action: string;
  comment: string | null;
  createdAt: string;
  actorName: string | null;
};

export type PerformanceDocumentRow = {
  id: string;
  seq: number | null;
  title: string | null;
  fileName: string;
  createdAt: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function dateString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return null;
}

export function PerformanceReportView({
  t,
  locale,
  initialReport,
  initialEvents,
  initialDocuments,
  canReview,
  canEdit,
  currentUserId,
  currentUserName,
  savedMessage,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  initialReport: PerformanceReportDetail;
  initialEvents: PerformanceReviewEventRow[];
  initialDocuments: PerformanceDocumentRow[];
  canReview: boolean;
  canEdit: boolean;
  currentUserId: string;
  currentUserName: string;
  savedMessage: string | null;
}) {
  const x = t.management.performance;
  const [report, setReport] = useState(initialReport);
  const [events, setEvents] = useState(initialEvents);
  const [documents, setDocuments] = useState(initialDocuments);
  const [local, setLocal] = useState(false);
  const [toast, setToast] = useState<string | null>(savedMessage);
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [row, eventRows, documentRows, users] = await Promise.all([
        bridge.getRecord({ resource: "DailyPerformanceReport", id: initialReport.id }),
        bridge.listRecords({
          resource: "PerformanceReviewEvent",
          limit: 500,
          where: { reportId: initialReport.id },
        }),
        bridge.listRecords({
          resource: "HrDocument",
          limit: 500,
          where: { performanceReportId: initialReport.id },
        }),
        bridge.listRecords({ resource: "User", limit: 2000 }),
      ]);
      if (!row) return;
      const usersById = new Map(users.map((user) => [asString(user.id), user]));
      const userName = (id: unknown) => nullableString(usersById.get(asString(id))?.fullName);
      const [employee, department] = await Promise.all([
        row.employeeId ? bridge.getRecord({ resource: "Employee", id: asString(row.employeeId) }) : null,
        row.departmentId ? bridge.getRecord({ resource: "Department", id: asString(row.departmentId) }) : null,
      ]);
      setReport({
        id: asString(row.id),
        seq: typeof row.seq === "number" ? row.seq : null,
        reportDate: dateString(row.reportDate) ?? "",
        employeeId: nullableString(row.employeeId),
        employeeName: nullableString(employee?.fullName),
        employeeSeq: typeof employee?.seq === "number" ? employee.seq : null,
        departmentName: asString(department?.name) || "—",
        departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
        workCompleted: asString(row.workCompleted),
        activities: nullableString(row.activities),
        achievements: nullableString(row.achievements),
        challenges: nullableString(row.challenges),
        status: asString(row.status) || "DRAFT",
        managementComment: nullableString(row.managementComment),
        submittedById: nullableString(row.submittedById),
        submittedByName:
          userName(row.submittedById) ??
          (nullableString(row.submittedById) === currentUserId ? currentUserName : null),
        submittedAt: dateString(row.submittedAt),
        // The server names the reviewer from the included user; the mirror has
        // that user, so read the same name instead of leaving a dash.
        reviewedByName: userName(row.reviewedById),
        reviewedAt: dateString(row.reviewedAt),
        createdAt: dateString(row.createdAt) ?? "",
      });
      setEvents(
        eventRows
          .map((event) => ({
            id: asString(event.id),
            action: asString(event.action),
            comment: nullableString(event.comment),
            createdAt: dateString(event.createdAt) ?? "",
            actorName: userName(event.actorId),
          }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      );
      setDocuments(
        documentRows.map((document) => ({
          id: asString(document.id),
          seq: typeof document.seq === "number" ? document.seq : null,
          title: nullableString(document.title),
          fileName: asString(document.fileName) || "—",
          createdAt: dateString(document.createdAt) ?? "",
        })),
      );
      setLocal(true);
    } catch {
      // Keep the server-rendered snapshot if the local profile is closed.
    }
  }, [currentUserId, currentUserName, initialReport.id]);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => void reload(), 10_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const number = report.seq === null ? "—" : reportNumber(report.seq, report.reportDate);
  const owner = report.submittedById !== null && report.submittedById === currentUserId;
  const canReviewNow = report.status === "SUBMITTED" && !owner && canReview;
  const editable = (report.status === "DRAFT" || report.status === "RETURNED") && canEdit && owner;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={number}
        title={`${x.title} · ${formatDay(report.reportDate, localeKey)}`}
        printTitle={x.title}
        printLabel={t.common.print}
        printPeriod={`${number} · ${formatDay(report.reportDate, localeKey)}`}
        printFilters={[
          `${x.department}: ${locale === "sw" ? report.departmentNameSw : report.departmentName}`,
          `${t.management.fields.status}: ${x.statuses[report.status as keyof typeof x.statuses] ?? report.status}`,
        ]}
        description={locale === "sw" ? report.departmentNameSw : report.departmentName}
        backHref="/management/performance"
        backLabel={x.back}
        actions={
          <>
            <StatusBadge
              status={hrStatusKey(report.status)}
              label={x.statuses[report.status as keyof typeof x.statuses] ?? report.status}
            />
            {editable ? (
              <Link
                href={`/management/performance/${report.id}/edit`}
                className={buttonClasses({ variant: "navy" })}
              >
                <Pencil className="h-4 w-4" aria-hidden />
                {report.status === "RETURNED" ? x.resubmit : x.editDraft}
              </Link>
            ) : null}
          </>
        }
      />

      {toast ? <FlashToast>{toast}</FlashToast> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{x.workCompleted}</h2>
            </div>
            <div className="space-y-4 p-5 sm:p-6">
              <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink">{report.workCompleted}</p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg bg-canvas/70 p-3.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{x.activities}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.activities || "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-canvas/70 p-3.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{x.achievements}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.achievements || "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-canvas/70 p-3.5 sm:col-span-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{x.challenges}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink">
                    {report.challenges || "—"}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {canReviewNow ? (
            <section className="print-hidden card">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="section-title">{x.reviewTitle}</h2>
              </div>
              <div className="p-5 sm:p-6">
                <PerformanceReviewForm
                  t={t}
                  reportId={report.id}
                  allowed={{ review: true, return: true }}
                  defaultComment={report.managementComment ?? ""}
                  onReviewed={() => {
                    setToast(t.management.saved);
                    void reload();
                  }}
                />
              </div>
            </section>
          ) : owner && report.status !== "DRAFT" ? (
            <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3 text-[12.5px] text-muted">
              {x.cannotReviewOwn}
            </div>
          ) : report.status === "DRAFT" ? (
            <div className="print-hidden rounded-xl border border-line bg-canvas/70 px-4 py-3 text-[12.5px] text-muted">
              {x.notSubmitted}
            </div>
          ) : null}

          {report.managementComment ? (
            <section className="card card-pad">
              <h2 className="section-title">{x.managementComment}</h2>
              <p className="mt-2 whitespace-pre-wrap text-[13px] leading-6 text-ink">{report.managementComment}</p>
              <p className="mt-2 text-[11px] text-muted">
                {report.reviewedByName ?? "—"}
                {report.reviewedAt ? ` · ${formatDayTime(report.reviewedAt, localeKey)}` : ""}
              </p>
            </section>
          ) : null}
        </div>

        <aside className="space-y-5">
          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{x.timeline}</h2>
            </div>
            <ol className="relative space-y-4 px-5 py-5">
              <li className="relative border-l border-line pl-4">
                <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-navy" aria-hidden />
                <p className="text-[12.5px] font-semibold text-navy">{x.statuses.DRAFT}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {report.submittedByName ?? "—"} · {formatDayTime(report.createdAt, localeKey)}
                </p>
              </li>
              {events.map((event) => (
                <li key={event.id} className="relative border-l border-line pl-4">
                  <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-orange-600" aria-hidden />
                  <p className="text-[12.5px] font-semibold text-navy">
                    {event.action === "RESUBMITTED"
                      ? x.resubmit
                      : x.statuses[event.action as keyof typeof x.statuses] ?? event.action}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {event.actorName ?? "—"} · {formatDayTime(event.createdAt, localeKey)}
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
              <h2 className="section-title">{x.documents}</h2>
            </div>
            {documents.length === 0 ? (
              <p className="px-5 py-6 text-center text-[12.5px] text-muted">{x.noDocuments}</p>
            ) : (
              <ul className="divide-y divide-line px-5">
                {documents.map((document) => (
                  <li key={document.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-ink print:overflow-visible print:whitespace-normal print:break-words print:text-clip">
                          {document.title ?? document.fileName}
                        </p>
                        <p className="text-[10.5px] text-muted">
                          {documentNumber(document.seq ?? 0)} · {formatDay(document.createdAt, localeKey)}
                        </p>
                      </div>
                    </div>
                    {local ? null : (
                      <a
                        href={`/api/hr/documents/${document.id}`}
                        className="print-hidden inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-orange-700 hover:underline"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden />
                        {t.common.download}
                      </a>
                    )}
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
                  {report.employeeName && report.employeeSeq !== null
                    ? `${report.employeeName} · ${employeeNumber(report.employeeSeq)}`
                    : report.employeeName ?? x.legacyReport}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{x.submittedBy}</dt>
                <dd className="text-right font-medium text-ink">{report.submittedByName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{x.submittedAt}</dt>
                <dd className="text-right font-medium text-ink">
                  {report.submittedAt ? formatDayTime(report.submittedAt, localeKey) : "—"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{x.reviewedBy}</dt>
                <dd className="text-right font-medium text-ink">{report.reviewedByName ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{x.reviewedAt}</dt>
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
